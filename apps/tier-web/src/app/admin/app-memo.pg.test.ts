import { MemoCard } from '@/components/MemoCard';
import { createTierPostgrestFixture } from '@/test-utils/postgrest-fixture';
import { ToastProvider } from '@darun/ui';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate as migrateDrizzle } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { type AppMemo, updateAppMemo } from './actions';
import AdminPage from './page';

const databaseUrl = process.env.MEMO_TEST_DATABASE_URL;
const restUrl = process.env.MEMO_TEST_POSTGREST_URL;
const fixture = vi.hoisted(() => ({ client: undefined as unknown }));
vi.mock('@/utils/admin', () => ({ getAdminAccess: async () => ({ status: 'admin' }) }));
vi.mock('@/utils/supabase/server', () => ({
  createClient: () => fixture.client,
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/components/admin/DeleteAppButton', () => ({ DeleteAppButton: () => null }));
vi.mock('./AdminSearchInput', () => ({ AdminSearchInput: () => null }));
vi.mock('./AppStoreScrapeForm', () => ({ AppStoreScrapeForm: () => null }));
vi.mock('./TierSelect', () => ({ TierSelect: () => null }));

describe.skipIf(!databaseUrl)('app memo actions with PostgreSQL and PostgREST', () => {
  const appId = '00000000-0000-0000-0000-000000000463';
  let ownsJournalSchema = false;

  const database = createTierPostgrestFixture(databaseUrl, restUrl, 'darun_memo_integrity');
  const { sql } = database;
  beforeAll(async () => {
    await database.prepare();
    fixture.client = database.client;
  });

  beforeEach(async () => {
    if (ownsJournalSchema) {
      await sql`drop schema memo_test_migrations cascade`;
      ownsJournalSchema = false;
    }
    await sql`truncate public.apps cascade`;
    await sql`insert into public.apps (id, app_store_id, name) values (${appId}, 'id463', 'Memo app')`;
  });

  afterAll(async () => {
    try {
      if (ownsJournalSchema) await sql`drop schema memo_test_migrations cascade`;
    } finally {
      await database.close();
    }
  });

  const storedMemos = () => sql`select content from public.memos where app_id = ${appId}`;

  async function save(content: string, previous: AppMemo | null) {
    const result = await updateAppMemo(appId, content, previous);
    if (result.status !== 'saved') throw new Error(`unexpected ${result.status}`);
    return result.memo;
  }

  it('concurrent first saves keep the first memo and show it to the other writer', async () => {
    const results = await Promise.all([
      updateAppMemo(appId, ' First writer ', null),
      updateAppMemo(appId, ' Second writer ', null),
    ]);
    const saved = results.find(result => result.status === 'saved');
    const conflict = results.find(result => result.status === 'conflict');
    if (!saved?.memo || !conflict) throw new Error('expected one saved memo and one conflict');
    expect(conflict.current).toEqual(saved.memo);
    expect(await storedMemos()).toEqual([{ content: saved.memo.content }]);
    expect(renderToStaticMarkup(await MemoCard({ appId }))).toContain(saved.memo.content);

    const updated = await save(' Updated memo\nSecond line ', conflict.current);
    expect(renderToStaticMarkup(await MemoCard({ appId }))).toContain('Updated memo\nSecond line');
    expect(await save(' \n ', updated)).toBeNull();
    expect(await storedMemos()).toHaveLength(0);
    expect(await MemoCard({ appId })).toBeNull();
    expect(await save('', null)).toBeNull();
    expect(await sql`select * from public.memos`).toHaveLength(0);
  });

  it('keeps the earlier of two edits or deletions of the same memo until the latest one is confirmed', async () => {
    const original = await save('Original memo', null);
    const first = await save('First editor', original);

    for (const content of ['Second editor', '']) {
      expect(await updateAppMemo(appId, content, original)).toEqual({ status: 'conflict', current: first });
      expect(await storedMemos()).toEqual([{ content: 'First editor' }]);
    }

    await save('', first);
    expect(await updateAppMemo(appId, 'Second editor', first)).toEqual({ status: 'conflict', current: null });
    expect(await storedMemos()).toHaveLength(0);
    await save('Second editor', null);
    expect(await storedMemos()).toEqual([{ content: 'Second editor' }]);
  });

  it('lets exactly one of two simultaneous edits of the same memo through', async () => {
    const original = await save('Original memo', null);
    const results = await Promise.all([
      updateAppMemo(appId, 'First editor', original),
      updateAppMemo(appId, 'Second editor', original),
    ]);
    expect(results.map(result => result.status).sort()).toEqual(['conflict', 'saved']);
    const saved = results.find(result => result.status === 'saved');
    expect(await storedMemos()).toEqual([{ content: saved?.memo?.content }]);
  });

  it('matches memos stored with microseconds or without an update time', async () => {
    for (const updatedAt of ['2026-12-30 01:02:03.456789', null]) {
      await sql`truncate public.memos`;
      await sql`insert into public.memos (app_id, content, updated_at) values (${appId}, 'Stored', ${updatedAt}::text::timestamp)`;
      const { data } = await database.client
        .from('apps')
        .select('memos(content, updated_at)')
        .eq('id', appId)
        .single<{ memos: AppMemo }>();
      await save('Edited', data!.memos);
      expect(await storedMemos()).toEqual([{ content: 'Edited' }]);
    }
  });

  it('the migration rejects historical duplicates without changing their contents', async () => {
    await sql`alter table public.memos drop constraint if exists memos_app_id_unique`;
    await sql`insert into public.memos (app_id, content) values (${appId}, 'Keep A'), (${appId}, 'Keep B')`;
    const before = await sql`select * from public.memos order by id`;
    const migration = await readFile(new URL('../../../drizzle/0003_atomic_memos.sql', import.meta.url), 'utf8');
    await expect(sql.begin(transaction => transaction.unsafe(migration))).rejects.toMatchObject({
      message: expect.stringContaining('Duplicate app memos'),
    });
    expect(await sql`select * from public.memos order by id`).toEqual(before);
    await sql`delete from public.memos where id = ${before[1].id}`;
    await sql.begin(transaction => transaction.unsafe(migration));
    expect(await sql`select * from public.memos`).toEqual([before[0]]);
    await expect(sql`insert into public.memos (app_id, content) values (${appId}, 'Duplicate')`).rejects.toMatchObject({
      code: '23505',
    });
  });

  it('carries the actual apps memo embed into the editor after reload, edit and deletion', async () => {
    const client = database.client;
    const editorValue = async () => {
      const markup = renderToStaticMarkup(
        createElement(ToastProvider, null, await AdminPage({ searchParams: Promise.resolve({}) }))
      );
      return markup.match(/<textarea\b[^>]*>([\s\S]*?)<\/textarea>/)?.[1];
    };
    const existing = await save('Existing memo\nSecond line', null);
    const { data, error } = await client
      .from('apps')
      .select('id,memos(content)')
      .eq('id', appId)
      .single()
      .overrideTypes<{ memos: unknown }, { merge: false }>();
    expect(error).toBeNull();
    expect(data?.memos).toEqual({ content: 'Existing memo\nSecond line' });
    expect(await editorValue()).toBe('Existing memo\nSecond line');
    const edited = await save('Edited memo', existing);
    expect(await editorValue()).toBe('Edited memo');
    await save('', edited);
    expect(await editorValue()).toBe('');
  });

  it('commits the documented manual SQL batch without introducing a database journal', async () => {
    await sql`alter table public.memos drop constraint memos_app_id_unique`;
    await sql`insert into public.memos (app_id, content) values (${appId}, 'Preserve manual memo')`;
    const before = await sql`select * from public.memos`;
    const migration = await readFile(new URL('../../../drizzle/0003_atomic_memos.sql', import.meta.url), 'utf8');
    const unfinished = postgres(databaseUrl!, { max: 1, onnotice: () => {} });
    try {
      await unfinished.unsafe(migration);
    } finally {
      await unfinished.end();
    }
    expect(
      await sql`select conname from pg_constraint where conrelid = 'public.memos'::regclass
      and conname = 'memos_app_id_unique'`
    ).toHaveLength(0);
    const manual = postgres(databaseUrl!, { max: 1, onnotice: () => {} });
    try {
      await manual.unsafe(`${migration}\nCOMMIT;`);
    } finally {
      await manual.end();
    }
    expect(
      await sql`select conname from pg_constraint where conrelid = 'public.memos'::regclass
      and conname = 'memos_app_id_unique'`
    ).toHaveLength(1);
    expect(await sql`select * from public.memos`).toEqual(before);
    expect((await sql`select to_regclass('drizzle.__drizzle_migrations') as name`)[0].name).toBeNull();
  });

  it.each([false, true])('rolls back a failed journal write and retries (fresh database: %s)', async fresh => {
    await sql`alter table public.memos drop constraint memos_app_id_unique`;
    await sql`drop function public.delete_confirmed_app(uuid,uuid,jsonb)`;
    await sql`drop function public.assign_app_tier(uuid,uuid,integer,integer,timestamp,text)`;
    await sql`drop table public.tier_changes`;
    if (fresh) await sql`drop table public.memos, public.tiers, public.apps, public.users cascade`;
    const [schema] = await sql`select to_regnamespace('memo_test_migrations') as name`;
    if (schema.name !== null) throw new Error('Memo migration journal fixture already exists');
    await sql`create schema memo_test_migrations`;
    ownsJournalSchema = true;
    await sql`create table memo_test_migrations.__drizzle_migrations
      (id serial primary key, hash text not null, created_at bigint)`;
    const migrationsFolder = new URL('../../../drizzle/', import.meta.url).pathname;
    const migrations = readMigrationFiles({ migrationsFolder });
    const memoIndex = migrations.findIndex(migration =>
      migration.sql.some(statement => statement.includes('ADD CONSTRAINT "memos_app_id_unique"'))
    );
    expect(memoIndex).toBe(3);
    for (const migration of fresh ? [] : migrations.slice(0, memoIndex)) {
      await sql`insert into memo_test_migrations.__drizzle_migrations (hash, created_at)
        values (${migration.hash}, ${migration.folderMillis})`;
    }
    const before = await sql`select * from memo_test_migrations.__drizzle_migrations order by id`;
    await sql.unsafe(`create function memo_test_migrations.reject_journal() returns trigger language plpgsql as $$
      begin if new.created_at = ${migrations[memoIndex].folderMillis} then
        raise exception 'injected journal write failure'; end if; return new; end $$`);
    await sql`create trigger reject_journal before insert on memo_test_migrations.__drizzle_migrations
      for each row execute function memo_test_migrations.reject_journal()`;
    const apply = () => migrateDrizzle(drizzle(sql), { migrationsFolder, migrationsSchema: 'memo_test_migrations' });
    await expect(apply()).rejects.toThrow();
    const prefix = migrations
      .slice(0, memoIndex)
      .map(({ hash, folderMillis }) => ({ hash, created_at: String(folderMillis) }));
    expect(await sql`select hash, created_at from memo_test_migrations.__drizzle_migrations order by id`).toEqual(
      prefix
    );
    if (!fresh) expect(await sql`select * from memo_test_migrations.__drizzle_migrations order by id`).toEqual(before);
    expect(
      await sql`select conname from pg_constraint where conrelid = 'public.memos'::regclass
      and conname = 'memos_app_id_unique'`
    ).toHaveLength(0);
    await sql`drop trigger reject_journal on memo_test_migrations.__drizzle_migrations`;
    await apply();
    expect(
      await sql`select conname from pg_constraint where conrelid = 'public.memos'::regclass
      and conname = 'memos_app_id_unique'`
    ).toHaveLength(1);
    expect(await sql`select hash, created_at from memo_test_migrations.__drizzle_migrations order by id`).toEqual([
      ...prefix,
      ...migrations.slice(memoIndex).map(({ hash, folderMillis }) => ({ hash, created_at: String(folderMillis) })),
    ]);
    await apply();
    expect(await sql`select * from memo_test_migrations.__drizzle_migrations`).toHaveLength(migrations.length);
  });
});
