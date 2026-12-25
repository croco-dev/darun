import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { createHash } from 'crypto';
import { existsSync, readFileSync } from 'fs';
import { join, resolve } from 'path';
import { parseArgs } from 'util';
import {
  findLaterObjects,
  findSchemaDifferences,
  findUndetectableMigrations,
  verifyInitialSchema,
} from './verify-initial-schema';

export type JournalEntry = {
  idx: number;
  version: string;
  when: number;
  tag: string;
  breakpoints: boolean;
};

export type Journal = {
  version: string;
  dialect: string;
  entries: JournalEntry[];
};

export function validateJournalEntries(entries: JournalEntry[]): void {
  if (!entries || entries.length === 0) {
    throw new Error('Migration journal has no entries');
  }

  for (let i = 1; i < entries.length; i++) {
    const prev = entries[i - 1]!;
    const curr = entries[i]!;

    if (curr.when <= prev.when) {
      throw new Error(
        `Migration timestamp ordering error: "${curr.tag}" (when: ${curr.when}) is <= "${prev.tag}" (when: ${prev.when}). Drizzle migrator requires strictly increasing timestamps!`
      );
    }
  }
}

async function verifyAppliedHistory(
  client: postgres.Sql,
  entries: JournalEntry[],
  migrationsFolder: string
): Promise<void> {
  const [table] = await client`SELECT to_regclass('drizzle.__drizzle_migrations') AS name`;
  if (!table?.['name']) return;
  const recorded = await client`SELECT hash, created_at FROM "drizzle"."__drizzle_migrations" ORDER BY created_at`;
  const byTimestamp = new Map(entries.map(entry => [String(entry.when), entry]));
  const seen = new Set<string>();
  for (const row of recorded) {
    const timestamp = String(row['created_at']);
    const entry = byTimestamp.get(timestamp);
    if (!entry) {
      throw new Error('Unknown applied migration history: timestamp is absent from the journal; history is unchanged');
    }
    if (seen.has(timestamp)) {
      throw new Error(`Duplicate applied migration history: "${entry.tag}"; history is unchanged`);
    }
    seen.add(timestamp);
    const sql = readFileSync(join(migrationsFolder, `${entry.tag}.sql`), 'utf8');
    const expectedHash = createHash('sha256').update(sql).digest('hex');
    if (row['hash'] !== expectedHash) {
      throw new Error(
        `Applied migration hash mismatch: "${entry.tag}"; restore the original SQL, history is unchanged`
      );
    }
  }
  // Drizzle resumes after the greatest timestamp, so a hole would silently skip SQL.
  for (let i = 0; i < recorded.length; i++) {
    const entry = entries[i]!;
    if (!seen.has(String(entry.when))) {
      throw new Error(`Missing applied migration history: "${entry.tag}"; history is unchanged`);
    }
  }
}

type AppliedState = { tag: string; laterObjects: string[] };

/**
 * The latest migration whose resulting schema is present. Objects of later migrations mean that one was applied
 * only in part: recording either side of it would skip or replay SQL.
 */
async function findAppliedState(
  client: postgres.Sql,
  entries: JournalEntry[],
  migrationsFolder: string
): Promise<AppliedState | undefined> {
  const tags = entries.map(entry => entry.tag);
  for (const tag of [...tags].reverse()) {
    if ((await findSchemaDifferences(client, migrationsFolder, tag)).length) continue;
    const appliedCount = tags.indexOf(tag) + 1;
    const undetectable = findUndetectableMigrations(migrationsFolder, tags.slice(0, appliedCount));
    if (undetectable.length) {
      throw new Error(
        `Cannot tell from the schema whether these migrations ran; no baseline recorded. Add a read-only query that reports what is missing: ${undetectable.map(name => `baseline/${name}.sql`).join(', ')}`
      );
    }
    const laterTags = tags.slice(appliedCount);
    return { tag, laterObjects: await findLaterObjects(client, migrationsFolder, tag, laterTags) };
  }
  return undefined;
}

type MigrationOptions = {
  migrationsFolder: string;
  /** Record only the initial migration after verifying it. */
  baselineInitial: boolean;
  /** Record every migration up to this tag after verifying that the database is exactly there. */
  baselineThrough?: string;
  /** Name the detected migration when an unrecorded database is refused. */
  detectApplied: boolean;
};

function readOptions(): MigrationOptions {
  const { values } = parseArgs({
    options: {
      'baseline-initial': { type: 'boolean', default: false },
      'baseline-through': { type: 'string' },
      'migrations-folder': { type: 'string' },
    },
  });
  const folder = values['migrations-folder'];
  if (values['baseline-initial'] && values['baseline-through'] !== undefined) {
    throw new Error('Use either --baseline-initial or --baseline-through <tag>');
  }
  return {
    migrationsFolder: folder ? resolve(folder) : join(__dirname, 'migrations'),
    baselineInitial: values['baseline-initial'],
    baselineThrough: values['baseline-through'],
    detectApplied: folder !== undefined,
  };
}

async function refuseUnrecordedSchema(
  client: postgres.Sql,
  entries: JournalEntry[],
  { migrationsFolder, detectApplied }: MigrationOptions
): Promise<void> {
  const tables = await client`
    SELECT 1 FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f') LIMIT 1
  `;
  if (!tables.length) return;
  if (!detectApplied) {
    throw new Error(
      'Unrecorded existing schema: inspect it and explicitly run migrate --baseline-initial; no baseline recorded'
    );
  }
  const applied = await findAppliedState(client, entries, migrationsFolder);
  if (applied?.laterObjects.length) {
    const next = entries[entries.findIndex(entry => entry.tag === applied.tag) + 1]!.tag;
    const missing = await findSchemaDifferences(client, migrationsFolder, next);
    throw new Error(
      `Unrecorded existing schema is between migrations: it matches "${applied.tag}" but already has ${applied.laterObjects.join(', ')}. Repair it first; no baseline recorded. Differences from "${next}":\n${missing.join('\n')}`
    );
  }
  if (applied) {
    throw new Error(
      `Unrecorded existing schema: it matches "${applied.tag}". Back up the database, then explicitly run migrate --baseline-through ${applied.tag}; no baseline recorded`
    );
  }
  const differences = await findSchemaDifferences(client, migrationsFolder, entries[0]!.tag);
  throw new Error(
    `Unrecorded existing schema matches no migration; no baseline recorded. Differences from "${entries[0]!.tag}":\n${differences.join('\n')}`
  );
}

/** Returns the migrations to record as already applied. Nothing is written here. */
async function verifyBaselineRequest(
  client: postgres.Sql,
  entries: JournalEntry[],
  options: MigrationOptions
): Promise<JournalEntry[]> {
  const { migrationsFolder, baselineInitial, baselineThrough } = options;
  const initialEntry = entries[0]!;
  const [journalTable] = await client`SELECT to_regclass('drizzle.__drizzle_migrations') AS name`;
  const recorded = journalTable?.['name'] ? await client`SELECT created_at FROM "drizzle"."__drizzle_migrations"` : [];
  if ((baselineInitial || baselineThrough !== undefined) && recorded.length > 0) {
    throw new Error('Baseline requires an unrecorded legacy database; existing migration history is unchanged');
  }
  if (baselineInitial) {
    await verifyInitialSchema(client, migrationsFolder, initialEntry.tag);
    return [initialEntry];
  }
  if (baselineThrough !== undefined) {
    const applied = await findAppliedState(client, entries, migrationsFolder);
    if (applied?.tag !== baselineThrough || applied.laterObjects.length) {
      const parts = applied?.laterObjects.length
        ? ` with parts of later migrations: ${applied.laterObjects.join(', ')}`
        : '';
      throw new Error(
        `Requested baseline does not match the database, which is at "${applied?.tag ?? 'no known migration'}"${parts}; no baseline recorded`
      );
    }
    return entries.slice(0, entries.findIndex(entry => entry.tag === applied.tag) + 1);
  }
  if (!recorded.some(row => Number(row['created_at']) === initialEntry.when)) {
    await refuseUnrecordedSchema(client, entries, options);
  }
  return [];
}

async function runMigrations(): Promise<void> {
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) {
    console.error('DATABASE_URL environment variable is required for migrations');
    process.exit(1);
  }

  const options = readOptions();
  const { migrationsFolder } = options;
  console.log('Starting database migrations');

  const client = postgres(databaseUrl, { prepare: false, max: 1 });
  const db = drizzle(client);

  try {
    await client`SET search_path TO public`;
    const journalPath = join(migrationsFolder, 'meta', '_journal.json');

    if (!existsSync(journalPath)) {
      throw new Error(`Migration journal not found at ${journalPath}`);
    }

    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as Journal;
    validateJournalEntries(journal.entries);

    await verifyAppliedHistory(client, journal.entries, migrationsFolder);

    const baseline = await verifyBaselineRequest(client, journal.entries, options);

    await client`CREATE SCHEMA IF NOT EXISTS "drizzle"`;
    await client`
      CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (
        id SERIAL PRIMARY KEY,
        hash text NOT NULL,
        created_at bigint
      )
    `;
    if (baseline.length) {
      const rows = baseline.map(entry => ({
        hash: createHash('sha256')
          .update(readFileSync(join(migrationsFolder, `${entry.tag}.sql`), 'utf8'))
          .digest('hex'),
        created_at: entry.when,
      }));
      await client`INSERT INTO "drizzle"."__drizzle_migrations" ${client(rows, 'hash', 'created_at')}`;
      console.log(`Baselined verified schema: ${baseline.map(entry => entry.tag).join(', ')}`);
    }

    const beforeMigrations = await client`
      SELECT created_at FROM "drizzle"."__drizzle_migrations"
    `;
    const beforeSet = new Set(beforeMigrations.map(r => Number(r['created_at'])));
    const pending = journal.entries.filter(e => !beforeSet.has(e.when));
    console.log(
      `Pending migrations (${pending.length}): ${pending.map(e => `${e.tag} (${e.when})`).join(', ') || 'none'}`
    );

    await migrate(db, { migrationsFolder });

    await verifyAppliedHistory(client, journal.entries, migrationsFolder);

    // Verify that every migration in _journal.json is recorded in __drizzle_migrations
    const afterMigrations = await client`
      SELECT created_at FROM "drizzle"."__drizzle_migrations"
    `;
    const afterSet = new Set(afterMigrations.map(r => Number(r['created_at'])));
    const unapplied = journal.entries.filter(e => !afterSet.has(e.when));

    if (unapplied.length > 0) {
      throw new Error(
        `Migration verification failed! The following migrations in _journal.json were skipped or not recorded in __drizzle_migrations: ${unapplied.map(e => `${e.tag} (${e.when})`).join(', ')}`
      );
    }

    console.log('✅ Database migrations completed successfully and verified against journal');
  } catch (error) {
    const message =
      error instanceof Error && !(error instanceof postgres.PostgresError)
        ? error.message
        : 'Database operation failed; inspect database diagnostics securely';
    console.error('❌ Migration failed:', message);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

if (process.env.NODE_ENV !== 'test' && require.main === module) {
  void runMigrations();
}
