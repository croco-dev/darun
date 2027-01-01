import { readMigrationFiles } from 'drizzle-orm/migrator';
import postgres from 'postgres';
import { expect, it } from 'vitest';

const url = process.env.TIER_HISTORY_DATABASE_URL;
it.skipIf(!url)(
  'records only actual transitions, serializes retries and rolls back a rejected history row',
  async () => {
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_history')
      throw new Error('Use an empty local darun_history database');
    const sql = postgres(url!, { onnotice: () => {}, max: 3 });
    const app = '00000000-0000-0000-0000-000000000001';
    const admin = '00000000-0000-0000-0000-000000000002';
    let owns = false;
    try {
      expect(await sql`select table_name from information_schema.tables where table_schema='public'`).toHaveLength(0);
      expect(
        await sql`select proname from pg_proc where pronamespace='public'::regnamespace and proname in ('assign_app_tier', 'delete_confirmed_app')`
      ).toHaveLength(0);
      owns = true;
      const migrations = readMigrationFiles({
        migrationsFolder: new URL('../../../drizzle/', import.meta.url).pathname,
      });
      const connection = await sql.reserve();
      try {
        for (const migration of migrations) await connection.unsafe(migration.sql.join(';\n') + '; COMMIT;');
      } finally {
        connection.release();
      }
      const roles = await sql`select rolname,
      has_function_privilege(rolname,'public.assign_app_tier(uuid,uuid,integer,integer,timestamp,text)','EXECUTE') as allowed,
      has_table_privilege(rolname,'public.tier_changes','SELECT') as readable,
      has_table_privilege(rolname,'public.tier_changes','INSERT') as writable
      from pg_roles where rolname in ('anon','authenticated','service_role')`;
      for (const role of roles) {
        expect(role.allowed).toBe(role.rolname === 'service_role');
        if (role.rolname !== 'service_role') {
          expect(role.readable).toBe(true);
          expect(role.writable).toBe(false);
        }
      }
      await sql`insert into users(id,email,is_admin) values (${admin},'test@example.invalid',true)`;
      await sql`insert into apps(id,name,app_store_id) values (${app},'달력','id123')`;
      const change = (tier: number, previous: number | null, at: string | null, reason: string, actor = admin) =>
        sql`select assign_app_tier(${app},${actor},${tier},${previous},${at}::text::timestamp,${reason})`;
      const current = async () => (await sql`select tier,assigned_at::text as at from tiers where app_id=${app}`)[0];
      const history = () => sql`select previous_tier,next_tier,reason from tier_changes order by changed_at`;
      await expect(change(2, null, null, '', app)).rejects.toThrow('Admin required');
      await change(2, null, null, '');
      const first = await current();
      await change(2, 2, first.at, '');
      expect(await current()).toEqual(first);
      expect(await history()).toHaveLength(0);
      await Promise.all([change(1, 2, first.at, '검색 개선'), change(1, 2, first.at, '검색 개선')]);
      expect(await history()).toEqual([{ previous_tier: 2, next_tier: 1, reason: '검색 개선' }]);
      const second = await current();
      expect(second.tier).toBe(1);
      await expect(change(3, 1, second.at, '   ')).rejects.toThrow('tier_changes_reason');
      expect(await current()).toEqual(second);
      await change(2, 1, second.at, '지원 범위 축소');
      await expect(change(1, 2, first.at, '검색 개선')).rejects.toThrow('Stale tier');
      expect((await current()).tier).toBe(2);
      expect(await history()).toHaveLength(2);
      expect((await history())[1]).toEqual({ previous_tier: 1, next_tier: 2, reason: '지원 범위 축소' });
    } finally {
      try {
        if (owns) {
          await sql`drop function if exists public.delete_confirmed_app(uuid,uuid,jsonb)`;
          await sql.unsafe(
            'DROP FUNCTION IF EXISTS public.assign_app_tier(uuid,uuid,integer,integer,timestamp,text); DROP TABLE IF EXISTS tier_changes,memos,tiers,apps,users CASCADE;'
          );
        }
      } finally {
        await sql.end();
      }
    }
  }
);
