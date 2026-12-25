import type postgres from 'postgres';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

type Column = { name: string; type: string; notNull: boolean; primaryKey: boolean; default?: string | number };
type InitialTable = {
  name: string;
  columns: Record<string, Column>;
  uniqueConstraints: Record<string, { columns: string[] }>;
  checkConstraints?: Record<string, { name: string }>;
  foreignKeys: Record<
    string,
    { tableTo: string; columnsFrom: string[]; columnsTo: string[]; onDelete: string; onUpdate: string }
  >;
  indexes: Record<
    string,
    {
      name: string;
      isUnique: boolean;
      method: string;
      columns: { expression: string; isExpression: boolean; asc: boolean; nulls: string }[];
    }
  >;
};

// These normalizations are limited to equivalent spellings in the immutable initial snapshot.
function normalize(value: string): string {
  return (
    value
      // Consume the entire quoted identifier, including escaped double quotes, before unquoting.
      .replace(/"(?:[^"]|"")*"/g, identifier => {
        const name = identifier.slice(1, -1);
        return /^[a-z_][a-z0-9_]*$/.test(name) ? name : identifier;
      })
      .replaceAll('character varying', 'varchar')
      .replaceAll('timestamp without time zone', 'timestamp')
      .replaceAll('CURRENT_TIMESTAMP', 'now()')
      .replace(/\s+/g, ' ')
      .replaceAll(' ON DELETE no action', '')
      .replaceAll(' ON UPDATE no action', '')
      .replace(/ ASC\b/g, '')
      .replace(/ desc\b/g, ' DESC')
      .replaceAll(' ', '')
  );
}

/** Snapshots omit functions, policies and grants, so a folder may hold read-only queries returning a `problem` per row. */
async function findUnsnapshottedDifferences(
  client: postgres.Sql,
  migrationsFolder: string,
  tag: string
): Promise<string[]> {
  const folder = join(migrationsFolder, 'baseline');
  if (!existsSync(folder)) return [];
  const differences: string[] = [];
  for (const file of readdirSync(folder).sort()) {
    if (file > `${tag}.sql`) continue;
    const rows = await client.unsafe<{ problem: string }[]>(readFileSync(join(folder, file), 'utf8'));
    differences.push(...rows.map(row => row.problem));
  }
  return differences;
}

function readSnapshotTables(migrationsFolder: string, tag: string): InitialTable[] {
  const snapshot = JSON.parse(
    readFileSync(join(migrationsFolder, 'meta', `${tag.split('_')[0]}_snapshot.json`), 'utf8')
  ) as { tables: Record<string, InitialTable> };
  return Object.values(snapshot.tables);
}

/** What compareTable looks for. It ignores leftovers, check expressions and row level security, so they are absent here. */
function requirements(table: InitialTable): string[] {
  return [
    ...Object.values(table.columns).map(
      column => `${column.name} ${column.type} ${column.notNull} ${String(column.default ?? '')}`
    ),
    ...requiredConstraints(table),
    ...Object.values(table.checkConstraints ?? {}).map(check => `CHECK ${check.name}`),
    ...Object.values(table.indexes).map(index => indexDefinition(table, index)),
  ].map(requirement => `${table.name}: ${normalize(requirement)}`);
}

/**
 * Read only: migrations that ask nothing new of the schema, such as row updates or drops, and have no query to tell
 * whether they ran. The database before one of these also matches the snapshot after it.
 */
export function findUndetectableMigrations(migrationsFolder: string, tags: string[]): string[] {
  return tags.filter((tag, index) => {
    if (index === 0 || existsSync(join(migrationsFolder, 'baseline', `${tag}.sql`))) return false;
    const previous = new Set(readSnapshotTables(migrationsFolder, tags[index - 1]!).flatMap(requirements));
    return readSnapshotTables(migrationsFolder, tag)
      .flatMap(requirements)
      .every(requirement => previous.has(requirement));
  });
}

function objectNames(tables: InitialTable[]): string[] {
  return tables.flatMap(table => [
    table.name,
    ...[
      ...Object.values(table.columns).map(column => column.name),
      ...Object.keys(table.uniqueConstraints),
      ...Object.keys(table.checkConstraints ?? {}),
      ...Object.keys(table.indexes),
    ].map(name => `${table.name}.${name}`),
  ]);
}

/** Read only: names what later migrations create but the database already has, so replaying them would fail. */
export async function findLaterObjects(
  client: postgres.Sql,
  migrationsFolder: string,
  tag: string,
  laterTags: string[]
): Promise<string[]> {
  const current = new Set(objectNames(readSnapshotTables(migrationsFolder, tag)));
  // A later table is enough to name; its own columns and constraints add nothing.
  const later = new Set(
    laterTags
      .flatMap(laterTag => objectNames(readSnapshotTables(migrationsFolder, laterTag)))
      .filter(name => !current.has(name) && (!name.includes('.') || current.has(name.split('.')[0]!)))
  );
  const existing = await client<{ name: string }[]>`
    WITH tables AS (
      SELECT c.oid, c.relname FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
    )
    SELECT relname AS name FROM tables
    UNION
    SELECT t.relname || '.' || a.attname FROM tables t
    JOIN pg_catalog.pg_attribute a ON a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
    UNION
    SELECT t.relname || '.' || k.conname FROM tables t
    JOIN pg_catalog.pg_constraint k ON k.conrelid = t.oid
    UNION
    SELECT t.relname || '.' || i.relname FROM tables t
    JOIN pg_catalog.pg_index x ON x.indrelid = t.oid
    JOIN pg_catalog.pg_class i ON i.oid = x.indexrelid
    ORDER BY name
  `;
  return existing.map(row => row.name).filter(name => later.has(name));
}

/** Read only: compares the database with the schema that the given migration leaves behind. */
export async function findSchemaDifferences(
  client: postgres.Sql,
  migrationsFolder: string,
  tag: string
): Promise<string[]> {
  const tables = readSnapshotTables(migrationsFolder, tag);
  const columns = await client<CatalogColumn[]>`
    SELECT c.relname AS table_name, a.attname AS column_name,
      format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS not_null,
      pg_get_expr(d.adbin, d.adrelid) AS default_value
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  `;
  const constraints = await client<CatalogConstraint[]>`
    SELECT c.relname AS table_name, k.conname AS constraint_name, k.contype AS type,
      pg_get_constraintdef(k.oid) AS definition,
      k.convalidated AS validated, k.condeferrable AS deferrable
    FROM pg_catalog.pg_constraint k
    JOIN pg_catalog.pg_class c ON c.oid = k.conrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
  `;
  const indexes = await client<CatalogIndex[]>`
    SELECT c.relname AS table_name, i.relname AS index_name,
      pg_get_indexdef(x.indexrelid) AS definition, x.indisvalid AS valid, x.indisready AS ready
    FROM pg_catalog.pg_index x
    JOIN pg_catalog.pg_class c ON c.oid = x.indrelid
    JOIN pg_catalog.pg_class i ON i.oid = x.indexrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
  `;
  const differences = tables.flatMap(table => compareTable(table, columns, constraints, indexes));
  // The queries may read objects that only exist once every table matches.
  return differences.length ? differences : findUnsnapshottedDifferences(client, migrationsFolder, tag);
}

/** Read only: no DDL, journal creation, or writes are performed before this passes. */
export async function verifyInitialSchema(client: postgres.Sql, migrationsFolder: string, tag: string): Promise<void> {
  const differences = await findSchemaDifferences(client, migrationsFolder, tag);
  if (differences.length) {
    throw new Error(`Initial schema is incompatible; no baseline recorded:\n${differences.join('\n')}`);
  }
}

type CatalogColumn = {
  table_name: string;
  column_name: string;
  type: string;
  not_null: boolean;
  default_value: string | null;
};
type CatalogConstraint = {
  table_name: string;
  constraint_name: string;
  type: string;
  definition: string;
  validated: boolean;
  deferrable: boolean;
};
type CatalogIndex = { table_name: string; index_name: string; definition: string; valid: boolean; ready: boolean };

function compareColumn(table: string, column: Column, found: CatalogColumn | undefined): string[] {
  const path = `${table}.${column.name}`;
  if (!found) return [`${path}: missing column`];
  const differences: string[] = [];
  if (normalize(found['type']) !== normalize(column.type)) differences.push(`${path}: incompatible type`);
  if (found['not_null'] !== column.notNull) differences.push(`${path}: incompatible nullability`);
  if (normalize(found['default_value'] ?? '') !== normalize(String(column.default ?? ''))) {
    differences.push(`${path}: incompatible default`);
  }
  return differences;
}

// PostgreSQL omits the default action and prints the others in upper case.
function referentialAction(event: 'DELETE' | 'UPDATE', action: string): string {
  return action === 'no action' ? '' : ` ON ${event} ${action.toUpperCase()}`;
}

// PostgreSQL rewrites check expressions, so only the name and validation state are comparable.
function compareChecks(table: InitialTable, constraints: CatalogConstraint[]): string[] {
  return Object.values(table.checkConstraints ?? {})
    .filter(
      check =>
        !constraints.some(
          row =>
            row['table_name'] === table.name &&
            row['type'] === 'c' &&
            row['constraint_name'] === check.name &&
            row['validated']
        )
    )
    .map(check => `${table.name}.${check.name}: missing or unvalidated check`);
}

// The caller pins search_path to public, so constraint targets in public are unqualified.
function requiredConstraints(table: InitialTable): string[] {
  const primary = Object.values(table.columns)
    .filter(column => column.primaryKey)
    .map(column => column.name);
  return [
    `PRIMARY KEY (${primary.join(',')})`,
    ...Object.values(table.uniqueConstraints).map(key => `UNIQUE (${key.columns.join(',')})`),
    ...Object.values(table.foreignKeys).map(
      key =>
        `FOREIGN KEY (${key.columnsFrom.join(',')}) REFERENCES ${key.tableTo}(${key.columnsTo.join(',')}) ${referentialAction('DELETE', key.onDelete)}${referentialAction('UPDATE', key.onUpdate)}`
    ),
  ];
}

// Preserve catalog definitions verbatim: qualifier text may occur inside quoted identifiers.
function compareConstraints(table: InitialTable, constraints: CatalogConstraint[]): string[] {
  return requiredConstraints(table)
    .filter(
      definition =>
        !constraints.some(
          row =>
            row['table_name'] === table.name &&
            row['validated'] &&
            !row['deferrable'] &&
            normalize(row['definition']) === normalize(definition)
        )
    )
    .map(definition => `${table.name}: missing or incompatible ${definition}`);
}

function indexColumn(column: InitialTable['indexes'][string]['columns'][number]): string {
  if (column.isExpression) return column.expression;
  const direction = column.asc ? '' : ' DESC';
  const defaultNulls = column.asc ? 'last' : 'first';
  const nulls = column.nulls === defaultNulls ? '' : ` NULLS ${column.nulls}`;
  return `${column.expression}${direction}${nulls}`;
}

// pg_get_indexdef always qualifies the indexed table with its schema.
function indexDefinition(table: InitialTable, index: InitialTable['indexes'][string]): string {
  const expressions = index.columns.map(indexColumn);
  const unique = index.isUnique ? 'UNIQUE ' : '';
  return `CREATE ${unique}INDEX ${index.name} ON public.${table.name} USING ${index.method} (${expressions.join(',')})`;
}

function compareIndexes(table: InitialTable, indexes: CatalogIndex[]): string[] {
  return Object.values(table.indexes)
    .filter(
      index =>
        !indexes.some(
          row =>
            row['table_name'] === table.name &&
            row['index_name'] === index.name &&
            row['valid'] &&
            row['ready'] &&
            normalize(row['definition']) === normalize(indexDefinition(table, index))
        )
    )
    .map(index => `${table.name}.${index.name}: missing or incompatible index`);
}

function compareTable(
  table: InitialTable,
  columns: CatalogColumn[],
  constraints: CatalogConstraint[],
  indexes: CatalogIndex[]
): string[] {
  const actual = columns.filter(row => row['table_name'] === table.name);
  if (!actual.length) return [`${table.name}: missing table`];
  return [
    ...Object.values(table.columns).flatMap(column =>
      compareColumn(
        table.name,
        column,
        actual.find(row => row['column_name'] === column.name)
      )
    ),
    ...compareConstraints(table, constraints),
    ...compareChecks(table, constraints),
    ...compareIndexes(table, indexes),
  ];
}
