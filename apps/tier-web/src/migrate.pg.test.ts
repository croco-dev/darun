import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const databaseUrl = process.env.TIER_MIGRATION_TEST_DATABASE_URL;
const appDir = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string) => readFileSync(new URL(`../drizzle/${path}`, import.meta.url), 'utf8');
const entries = (JSON.parse(read('meta/_journal.json')) as { entries: { tag: string; when: number }[] }).entries;
const tags = entries.map(entry => entry.tag);
const [initial, memos, atomicTiers, atomicMemos, tierChanges] = tags;
const supabaseRoles = ['anon', 'authenticated', 'service_role'];
const admin = '00000000-0000-0000-0000-000000000001';
const calendar = '00000000-0000-0000-0000-000000000002';

function connect(url: string) {
  return postgres(url, { max: 1, onnotice: () => {} });
}

/** Reproduces the manual procedure: each file is sent whole and committed once. */
async function applyByHand(sql: postgres.Sql, through: string) {
  for (const tag of tags.slice(0, tags.indexOf(through) + 1)) await sql.unsafe(`${read(`${tag}.sql`)}; COMMIT;`);
}

async function withDatabase(run: (sql: postgres.Sql, url: string) => Promise<void>) {
  const url = new URL(databaseUrl!);
  const cluster = connect(databaseUrl!);
  const name = `tier_migration_${randomUUID().replaceAll('-', '')}`;
  await cluster.unsafe(`CREATE DATABASE ${name}`);
  url.pathname = `/${name}`;
  const sql = connect(url.toString());
  try {
    await run(sql, url.toString());
  } finally {
    await sql.end();
    await cluster.unsafe(`DROP DATABASE ${name} WITH (FORCE)`);
    await cluster.end();
  }
}

function migrate(url: string, ...args: string[]) {
  return new Promise<{ status: number; output: string }>(resolve => {
    const child = execFile(
      'pnpm',
      ['run', 'migrate', ...args],
      { cwd: appDir, env: { ...process.env, NODE_ENV: 'development', DATABASE_URL: url }, timeout: 60_000 },
      (_error, stdout, stderr) => resolve({ status: child.exitCode ?? -1, output: stdout + stderr })
    );
  });
}

async function recordedTags(sql: postgres.Sql) {
  const [table] = await sql`SELECT to_regclass('drizzle.__drizzle_migrations') AS name`;
  if (!table.name) return [];
  const rows = await sql`SELECT created_at FROM drizzle.__drizzle_migrations ORDER BY created_at`;
  return rows.map(row => entries.find(entry => entry.when === Number(row.created_at))?.tag);
}

async function seedCalendar(sql: postgres.Sql) {
  await sql`INSERT INTO users (id, email) VALUES (${admin}, 'test@example.invalid')`;
  await sql`INSERT INTO apps (id, app_store_id, name) VALUES (${calendar}, '1', '달력')`;
}

describe.skipIf(!databaseUrl).concurrent('Tier DB migration (격리 PostgreSQL)', { timeout: 120_000 }, () => {
  const createdRoles: string[] = [];

  beforeAll(async () => {
    const target = new URL(databaseUrl!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_tier_migrations') {
      throw new Error('Use a dedicated local darun_tier_migrations database');
    }
    const cluster = connect(databaseUrl!);
    for (const role of supabaseRoles) {
      const [existing] = await cluster`SELECT 1 FROM pg_roles WHERE rolname = ${role}`;
      if (existing) continue;
      await cluster.unsafe(`CREATE ROLE ${role}`);
      createdRoles.push(role);
    }
    await cluster.end();
  });

  afterAll(async () => {
    const cluster = connect(databaseUrl!);
    for (const role of createdRoles) await cluster.unsafe(`DROP ROLE ${role}`);
    await cluster.end();
  });

  it('빈 DB에 모든 SQL을 적용하고, 다시 실행하면 아무것도 바꾸지 않는다', async () => {
    await withDatabase(async (sql, url) => {
      const first = await migrate(url);
      expect(first.status, first.output).toBe(0);
      expect(await recordedTags(sql)).toEqual(tags);
      const again = await migrate(url);
      expect(again.status, again.output).toBe(0);
      expect(again.output).toContain('Pending migrations (0): none');
      expect(await recordedTags(sql)).toEqual(tags);
    });
  });

  it.each(tags)('%s까지 수동 적용한 DB는 멈춰서 단계를 알리고, 그 단계를 지정하면 나머지만 적용한다', async applied => {
    await withDatabase(async (sql, url) => {
      await applyByHand(sql, applied);
      const automatic = await migrate(url);
      expect(automatic.status, automatic.output).toBe(1);
      expect(automatic.output).toContain(`--baseline-through ${applied}`);
      expect(await recordedTags(sql)).toEqual([]);

      const baseline = await migrate(url, '--baseline-through', applied);
      expect(baseline.status, baseline.output).toBe(0);
      expect(baseline.output).toContain(`Pending migrations (${tags.length - tags.indexOf(applied) - 1})`);
      expect(await recordedTags(sql)).toEqual(tags);
    });
  });

  it('관리자가 확인한 뒤 메모와 티어가 차례로 바뀌면 재확인 전까지 앱을 보존한다', async () => {
    await withDatabase(async (sql, url) => {
      const result = await migrate(url);
      expect(result.status, result.output).toBe(0);
      await seedCalendar(sql);
      const empty = { tier: null, assignedAt: null, memo: null, updatedAt: null };
      const remove = async (expected: Record<string, string | number | null>, client = sql) => {
        const [row] =
          await client`select delete_confirmed_app(${calendar}, ${admin}, ${client.json(expected)}) as result`;
        return row.result;
      };
      await sql`grant select, update, delete on apps, tiers, memos, users to service_role`;
      await sql`set role authenticated`;
      await expect(remove(empty)).rejects.toThrow('permission denied for function');
      await sql`set role service_role`;
      await expect(remove(empty)).rejects.toThrow('Admin required');
      await sql`reset role`;
      await sql`update users set is_admin = true where id = ${admin}`;
      await sql`insert into memos(app_id, content, updated_at) values (${calendar}, '근거', null)`;
      const memo = { ...empty, memo: '근거' };
      expect(await remove(empty)).toEqual({ status: 'conflict', current: memo });
      await sql`insert into tiers(app_id, assigned_by, tier, assigned_at) values (${calendar}, ${admin}, 0, '2026-12-01 11:22:33.456789')`;
      const assigned = { ...memo, tier: 0, assignedAt: '2026-12-01T11:22:33.456789' };
      expect(await remove(memo)).toEqual({ status: 'conflict', current: assigned });
      await sql`update memos set content = '추가 근거' where app_id = ${calendar}`;
      const edited = { ...assigned, memo: '추가 근거' };
      expect(await remove(assigned)).toEqual({ status: 'conflict', current: edited });
      await sql`update tiers set assigned_at = '2026-12-02' where app_id = ${calendar}`;
      const reassigned = { ...edited, assignedAt: '2026-12-02T00:00:00' };
      expect(await remove(edited)).toEqual({ status: 'conflict', current: reassigned });
      await sql`update memos set updated_at = '2026-12-03' where app_id = ${calendar}`;
      const saved = { ...reassigned, updatedAt: '2026-12-03T00:00:00' };
      expect(await remove(reassigned)).toEqual({ status: 'conflict', current: saved });
      const other = connect(url);
      try {
        await sql`set role service_role`;
        await other`set role service_role`;
        const [{ pid }] = await sql`select pg_backend_pid() as pid`;
        const writing = Promise.withResolvers<void>();
        const write = other.begin(async tx => {
          await tx`update memos set content = '동시 수정' where app_id = ${calendar}`;
          writing.resolve();
          await expect
            .poll(
              async () => {
                const [row] = await tx`select pg_backend_pid() = any(pg_blocking_pids(${pid})) as waiting`;
                return row.waiting;
              },
              { timeout: 5000 }
            )
            .toBe(true);
        });
        await Promise.race([writing.promise, write]);
        const [outcome] = await Promise.all([remove(saved), write]);
        const current = { ...saved, memo: '동시 수정' };
        expect(outcome).toEqual({ status: 'conflict', current });
        expect(await sql`select content from memos where app_id = ${calendar}`).toEqual([{ content: '동시 수정' }]);
        const results = await Promise.all([remove(current), remove(current, other)]);
        expect(results).toEqual(expect.arrayContaining([{ status: 'deleted' }, { status: 'missing' }]));
      } finally {
        await other.end();
      }
      expect(await sql`select * from memos`).toHaveLength(0);
      expect(await sql`select * from tiers`).toHaveLength(0);
    });
  });

  it.each([
    'GRANT EXECUTE ON FUNCTION public.delete_confirmed_app TO anon',
    'GRANT EXECUTE ON FUNCTION public.delete_confirmed_app TO PUBLIC',
    'REVOKE EXECUTE ON FUNCTION public.delete_confirmed_app FROM service_role',
    'ALTER FUNCTION public.delete_confirmed_app SECURITY DEFINER',
  ])('삭제 함수 권한이 다르면 수동 적용 이력을 등록하지 않는다: %s', async change => {
    await withDatabase(async (sql, url) => {
      const deletion = '0005_confirmed_app_delete';
      await applyByHand(sql, deletion);
      await sql.unsafe(change);
      for (const args of [[], ['--baseline-through', deletion]]) {
        const result = await migrate(url, ...args);
        expect(result.status, result.output).toBe(1);
        expect(result.output).toContain(tierChanges);
        expect(await recordedTags(sql)).toEqual([]);
      }
    });
  });

  it('실제와 다른 단계를 지정하면 이력도 schema도 바꾸지 않는다', async () => {
    await withDatabase(async (sql, url) => {
      await applyByHand(sql, atomicTiers);
      for (const wrong of [initial, memos, atomicMemos, tierChanges, 'unknown', '']) {
        const result = await migrate(url, `--baseline-through=${wrong}`);
        expect(result.status, result.output).toBe(1);
        expect(result.output).toContain(`which is at "${atomicTiers}"`);
      }
      expect(await recordedTags(sql)).toEqual([]);
      expect(await sql`SELECT to_regclass('public.tier_changes') AS name`).toEqual([{ name: null }]);
    });
  });

  it('중복 티어는 단계를 지정한 실행에서만 최신 한 건으로 정리한다', async () => {
    await withDatabase(async (sql, url) => {
      await applyByHand(sql, memos);
      await seedCalendar(sql);
      await sql`INSERT INTO tiers (app_id, assigned_by, tier, assigned_at) VALUES
        (${calendar}, ${admin}, 3, '2026-01-01'), (${calendar}, ${admin}, 1, '2026-02-01')`;
      expect((await migrate(url)).status).toBe(1);
      expect(await sql`SELECT tier FROM tiers`).toHaveLength(2);
      const baseline = await migrate(url, '--baseline-through', memos);
      expect(baseline.status, baseline.output).toBe(0);
      expect(await sql`SELECT tier FROM tiers`).toEqual([{ tier: 1 }]);
    });
  });

  it('중복 메모는 지우지 않고 0003에서 멈추며, 정리한 뒤 다시 실행하면 이어서 적용한다', async () => {
    await withDatabase(async (sql, url) => {
      await applyByHand(sql, memos);
      await seedCalendar(sql);
      await sql`INSERT INTO memos (app_id, content) VALUES (${calendar}, '첫 메모'), (${calendar}, '둘째 메모')`;
      const stopped = await migrate(url, '--baseline-through', memos);
      expect(stopped.status, stopped.output).toBe(1);
      expect(await recordedTags(sql)).toEqual([initial, memos, atomicTiers]);
      expect(await sql`SELECT content FROM memos`).toHaveLength(2);

      await sql`DELETE FROM memos WHERE content = '첫 메모'`;
      const resumed = await migrate(url);
      expect(resumed.status, resumed.output).toBe(0);
      expect(await recordedTags(sql)).toEqual(tags);
    });
  });

  it.each([
    ['함수', 'DROP FUNCTION public.assign_app_tier'],
    ['공개 읽기 정책', 'DROP POLICY tier_changes_read ON public.tier_changes'],
    ['RLS', 'ALTER TABLE public.tier_changes DISABLE ROW LEVEL SECURITY'],
    ['직접 쓰기 차단', 'GRANT UPDATE ON public.tiers TO authenticated'],
    ['함수 실행 권한 제한', 'GRANT EXECUTE ON FUNCTION public.assign_app_tier TO anon'],
    ['티어 범위 제약', 'ALTER TABLE public.tiers DROP CONSTRAINT tiers_tier_range'],
  ])('0004를 적용했어도 %s이(가) 빠지면 완료로 기록하지 않는다', async (_label, change) => {
    await withDatabase(async (sql, url) => {
      await applyByHand(sql, tierChanges);
      await sql.unsafe(change);
      const automatic = await migrate(url);
      expect(automatic.status, automatic.output).toBe(1);
      expect(automatic.output).not.toContain('--baseline-through');
      for (const tag of [tierChanges, atomicMemos]) {
        const result = await migrate(url, '--baseline-through', tag);
        expect(result.status, result.output).toBe(1);
      }
      expect(await recordedTags(sql)).toEqual([]);
    });
  });

  it.each([
    [
      '0004의 함수만 빠진 DB',
      tierChanges,
      'DROP FUNCTION public.assign_app_tier',
      atomicMemos,
      ['tier_changes', 'assign_app_tier: missing function'],
    ],
    [
      '메모 복구 도구로 memos를 만든 DB',
      memos,
      `ALTER TABLE public.memos DROP CONSTRAINT memos_app_id_apps_id_fk;
       ALTER TABLE public.memos ADD CONSTRAINT memos_app_id_apps_id_fk
         FOREIGN KEY (app_id) REFERENCES public.apps(id) ON DELETE CASCADE;
       ALTER TABLE public.memos ADD CONSTRAINT memos_app_id_unique UNIQUE (app_id)`,
      initial,
      ['memos', 'memos: missing or incompatible FOREIGN KEY'],
    ],
    [
      '0003의 유일 제약만 먼저 만든 DB',
      memos,
      'ALTER TABLE public.memos ADD CONSTRAINT memos_app_id_unique UNIQUE (app_id)',
      memos,
      ['memos.memos_app_id_unique'],
    ],
  ])('%s는 두 단계 사이라고 알리고 앞 단계로도 등록하지 않는다', async (_label, through, change, before, reported) => {
    await withDatabase(async (sql, url) => {
      await applyByHand(sql, through);
      await sql.unsafe(change);
      const automatic = await migrate(url);
      expect(automatic.status, automatic.output).toBe(1);
      expect(automatic.output).not.toContain('--baseline-through');
      for (const text of [before, ...reported]) expect(automatic.output).toContain(text);
      const baseline = await migrate(url, '--baseline-through', before);
      expect(baseline.status, baseline.output).toBe(1);
      expect(await recordedTags(sql)).toEqual([]);
    });
  });

  it('행만 바꾸는 SQL은 적용 여부를 알 수 없어 조회가 없으면 등록하지 않는다', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'tier-migrations-'));
    try {
      cpSync(fileURLToPath(new URL('../drizzle', import.meta.url)), folder, { recursive: true });
      const journal = JSON.parse(read('meta/_journal.json'));
      const last = journal.entries.at(-1);
      const prefix = String(last.idx + 1).padStart(4, '0');
      const next = `${prefix}_rename_calendar`;
      journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1, tag: next });
      writeFileSync(join(folder, 'meta/_journal.json'), JSON.stringify(journal));
      writeFileSync(join(folder, `meta/${prefix}_snapshot.json`), read(`meta/${last.tag.split('_')[0]}_snapshot.json`));
      writeFileSync(join(folder, `${next}.sql`), "UPDATE apps SET name = '새 달력' WHERE name = '달력'");
      await withDatabase(async (sql, url) => {
        await applyByHand(sql, last.tag);
        await seedCalendar(sql);
        for (const args of [[], ['--baseline-through', next], ['--baseline-through', last.tag]]) {
          const result = await migrate(url, '--migrations-folder', folder, ...args);
          expect(result.status, result.output).toBe(1);
          expect(result.output).toContain(`baseline/${next}.sql`);
        }
        expect(await recordedTags(sql)).toEqual([]);

        writeFileSync(
          join(folder, 'baseline', `${next}.sql`),
          "SELECT 'apps: calendar keeps its old name' AS problem FROM apps WHERE name = '달력'"
        );
        const baseline = await migrate(url, '--migrations-folder', folder, '--baseline-through', last.tag);
        expect(baseline.status, baseline.output).toBe(0);
        expect(await sql`SELECT name FROM apps`).toEqual([{ name: '새 달력' }]);
      });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('Tier SQL과 무관한 public 테이블이 있어도 단계를 찾는다', async () => {
    await withDatabase(async (sql, url) => {
      await applyByHand(sql, memos);
      await sql`CREATE TABLE unrelated (id uuid PRIMARY KEY)`;
      expect((await migrate(url)).output).toContain(`--baseline-through ${memos}`);
    });
  });

  it('어느 단계와도 맞지 않는 DB는 차이를 알리고 바꾸지 않는다', async () => {
    await withDatabase(async (sql, url) => {
      await applyByHand(sql, memos);
      await sql`ALTER TABLE apps DROP COLUMN icon_url`;
      const result = await migrate(url);
      expect(result.status, result.output).toBe(1);
      expect(result.output).toContain('apps.icon_url: missing column');
      expect(await recordedTags(sql)).toEqual([]);
    });
  });
});
