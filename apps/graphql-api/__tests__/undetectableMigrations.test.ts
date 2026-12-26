import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { findUndetectableMigrations } from '../scripts/verify-initial-schema';

const tierMigrations = resolve(__dirname, '../../tier-web/drizzle');
const latest = readFileSync(join(tierMigrations, 'meta/0004_snapshot.json'), 'utf8');
const [current, next] = ['0004_tier_changes', '0005_next'];

type Table = Record<
  'columns' | 'indexes' | 'checkConstraints' | 'uniqueConstraints',
  Record<string, Record<string, unknown>>
> & {
  isRLSEnabled: boolean;
};

describe('migrations whose result the schema comparison cannot see', () => {
  let folder: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'undetectable-migrations-'));
    mkdirSync(join(folder, 'meta'));
    mkdirSync(join(folder, 'baseline'));
    writeFileSync(join(folder, 'meta/0004_snapshot.json'), latest);
  });

  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  function undetectableAfter(change: (tables: Record<string, Table>) => void) {
    const snapshot = JSON.parse(latest);
    change(snapshot.tables);
    writeFileSync(join(folder, 'meta/0005_snapshot.json'), JSON.stringify(snapshot));
    return findUndetectableMigrations(folder, [current, next]);
  }

  it.each<[string, (tables: Record<string, Table>) => void]>([
    ['only changes rows', () => {}],
    ['only drops a column', tables => delete tables['public.apps']!.columns['icon_url']],
    ['only drops a constraint', tables => delete tables['public.memos']!.uniqueConstraints['memos_app_id_unique']],
    [
      'only rewrites a check expression',
      tables => {
        tables['public.tiers']!.checkConstraints['tiers_tier_range']!.value = 'tier BETWEEN 0 AND 4';
      },
    ],
    [
      'only enables row level security',
      tables => {
        tables['public.apps']!.isRLSEnabled = !tables['public.apps']!.isRLSEnabled;
      },
    ],
  ])('reports one that %s until a query can tell whether it ran', (_label, change) => {
    expect(undetectableAfter(change)).toEqual([next]);
    writeFileSync(join(folder, `baseline/${next}.sql`), 'SELECT 1');
    expect(undetectableAfter(change)).toEqual([]);
  });

  it.each<[string, (tables: Record<string, Table>) => void]>([
    [
      'adds a column',
      tables => {
        tables['public.apps']!.columns['summary'] = {
          name: 'summary',
          type: 'text',
          notNull: false,
          primaryKey: false,
        };
      },
    ],
    [
      'relaxes a column',
      tables => {
        tables['public.apps']!.columns['name']!.notNull = false;
      },
    ],
    [
      'renames a check',
      tables => {
        const checks = tables['public.tiers']!.checkConstraints;
        checks['tiers_range'] = { ...checks['tiers_tier_range'], name: 'tiers_range' };
        delete checks['tiers_tier_range'];
      },
    ],
  ])('accepts one that %s', (_label, change) => {
    expect(undetectableAfter(change)).toEqual([]);
  });

  it('accepts every Tier migration that was applied by hand', () => {
    const { entries } = JSON.parse(readFileSync(join(tierMigrations, 'meta/_journal.json'), 'utf8'));
    const tags = entries.map((entry: { tag: string }) => entry.tag);
    expect(findUndetectableMigrations(tierMigrations, tags.slice(0, tags.indexOf(current) + 1))).toEqual([]);
  });
});
