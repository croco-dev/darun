import { createTierPostgrestFixture } from '@/test-utils/postgrest-fixture';
import { mockedMethods } from '@darun/utils-vitest-config/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fetchAppsPage, fetchTierCounts } from './app-list';

const databaseUrl = process.env.APP_SEARCH_TEST_DATABASE_URL;
const restUrl = process.env.APP_SEARCH_TEST_POSTGREST_URL;

describe.skipIf(!databaseUrl)('public app lists through PostgREST and PostgreSQL', () => {
  let countUnavailable = false;
  const database = createTierPostgrestFixture(databaseUrl, restUrl, 'darun_app_search', async method => {
    if (method === 'HEAD' && countUnavailable) throw new DOMException('Count request unavailable', 'AbortError');
  });
  const { sql, client } = database;
  beforeAll(mockedMethods(database).prepare);
  afterAll(mockedMethods(database).close);
  beforeEach(async () => {
    await sql`delete from tiers`;
    await sql`delete from apps`;
  });

  it.each([
    ['Hello, world', 'Hello world'],
    ['Example (beta)', 'Example beta'],
    ['Say "hello"', 'Say hello'],
    ['Path \\ files', 'Path files'],
    ['100% ready', '1000 ready'],
    ['under_score', 'underXscore'],
    ['mix \\"quoted", (value)%_', 'mix quoted valueXX'],
    ['x),name.not.is.null', 'unrelated application'],
    ['*', 'unrelated application'],
    ['A*9', 'App 19'],
  ])('finds literal %s in either field without matching %s', async (term, decoy) => {
    await sql`insert into apps (app_store_id, name, description) values
      ('name', ${`Prefix ${term} suffix`}, null),
      ('description', 'Description match', ${`Prefix ${term} suffix`}),
      ('both', ${term}, ${term}),
      ('decoy', ${decoy}, ${decoy})`;

    const page = await fetchAppsPage(client, { searchTerm: `  ${term}  ` });
    expect(page.totalCount).toBe(3);
    expect(page.nextCursor).toBeNull();
    expect(page.apps.map(app => app.name).sort()).toEqual(['Description match', `Prefix ${term} suffix`, term].sort());
  });

  it.each([
    ['네이버 지도', ['네이버지도']],
    ['네이버지도', ['네이버지도']],
    ['카카오뱅크', ['카카오 뱅크']],
    ['카카 오뱅크', ['카카오 뱅크']],
    ['뱅크 카카오', ['카카오 뱅크']],
    ['29 cm', ['29CM']],
    ['네이버 길찾기', ['네이버지도']],
    ['a+ (b)', ['A+(B) Notes']],
    ['a.b', []],
    ['네이버 은행', []],
  ])('「%s」로 검색하면 띄어쓰기와 상관없이 단어가 모두 들어 있는 앱 %j을 찾는다', async (searchTerm, expected) => {
    await sql`insert into apps (app_store_id, name, description) values
      ('map', '네이버지도', '대중교통 길찾기'),
      ('bank', '카카오 뱅크', '모바일 은행'),
      ('shop', '29CM', null),
      ('notes', 'A+(B) Notes', null)`;
    const page = await fetchAppsPage(client, { searchTerm });
    expect(page.apps.map(app => app.name)).toEqual(expected);
    expect(page.totalCount).toBe(expected.length);
  });

  it('띄어 쓴 검색 결과를 이어 읽어도 앱이 빠지거나 겹치지 않는다', async () => {
    await sql`insert into apps (app_store_id, name)
      select i::text, case when i % 2 = 0 then '네이버지도 ' else '네이버 지도 ' end || lpad(i::text, 2, '0')
      from generate_series(0, 59) i`;
    await sql`insert into apps (app_store_id, name) values ('decoy', '네이버 웹툰')`;
    const ids: string[] = [];
    let after: Awaited<ReturnType<typeof fetchAppsPage>>['nextCursor'] = null;
    do {
      const page = await fetchAppsPage(client, { searchTerm: '네이버 지도', after });
      expect(page.totalCount).toBe(60);
      ids.push(...page.apps.map(app => app.id));
      after = page.nextCursor;
    } while (after && ids.length < 100);
    expect(ids).toHaveLength(60);
    expect(new Set(ids).size).toBe(60);
  });

  it.each(['insert', 'delete'] as const)('continues the full list after an earlier app %s', async mutation => {
    const apps = Array.from({ length: 26 }, (_, index) => ({
      app_store_id: String(index),
      name: `App ${String(index).padStart(2, '0')}`,
    }));
    await sql`insert into apps ${sql(apps, 'app_store_id', 'name')}`;
    const first = await fetchAppsPage(client);
    expect(first.apps.map(app => app.name)).toEqual(apps.slice(0, 24).map(app => app.name));
    expect(first.totalCount).toBe(26);
    if (mutation === 'insert') {
      await sql`insert into apps (app_store_id, name) values ('earlier', 'A new earlier app')`;
    } else {
      await sql`delete from apps where id = ${first.apps[0].id}`;
    }

    const second = await fetchAppsPage(client, { after: first.nextCursor });
    expect(second.apps.map(app => app.name)).toEqual(['App 24', 'App 25']);
    expect(second.totalCount).toBe(mutation === 'insert' ? 27 : 25);
    expect(second.nextCursor).toBeNull();
  });

  it.each([10, 24, 30])('lists %i apps with a tier before apps waiting for review across pages', async assigned => {
    const [user] = await sql`insert into users (email) values ('order@example.test')
      on conflict (email) do update set email = excluded.email returning id`;
    const names = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, index) => `${prefix} ${String(index).padStart(2, '0')}`);
    // Waiting apps sort first by name, so a single name order would put them on top.
    const waiting = names('A waiting', 26);
    const reviewed = names('B reviewed', assigned);
    const rows = [...waiting, ...reviewed].map(name => ({ app_store_id: name, name }));
    await sql`insert into apps ${sql(rows, 'app_store_id', 'name')}`;
    await sql`insert into tiers (app_id, assigned_by, tier)
      select id, ${user.id}, 0 from apps where name like 'B reviewed%'`;

    const listed: string[] = [];
    let after: Awaited<ReturnType<typeof fetchAppsPage>>['nextCursor'] = null;
    do {
      const page = await fetchAppsPage(client, { after });
      expect(page.totalCount).toBe(26 + assigned);
      listed.push(...page.apps.map(app => app.name));
      after = page.nextCursor;
    } while (after && listed.length < 100);
    expect(listed).toEqual([...reviewed, ...waiting]);
  });

  it('returns the next page when the separate count request fails', async () => {
    await sql`insert into apps (app_store_id, name)
      select i::text, 'App ' || lpad(i::text, 2, '0') from generate_series(0, 48) i`;
    const first = await fetchAppsPage(client);
    countUnavailable = true;
    try {
      const second = await fetchAppsPage(client, { after: first.nextCursor });
      expect(second.apps.map(app => app.name)).toEqual(Array.from({ length: 24 }, (_, i) => `App ${i + 24}`));
      expect(second.totalCount).toBeNull();
      expect(second.nextCursor?.name).toBe('App 47');

      const third = await fetchAppsPage(client, { after: second.nextCursor });
      expect(third.apps.map(app => app.name)).toEqual(['App 48']);
      expect(third.nextCursor).toBeNull();
    } finally {
      countUnavailable = false;
    }
  });

  it('combines literal search with a quoted, tied name and ID boundary', async () => {
    const name = 'App \\"beta", (test)%_';
    const id = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
    const apps = Array.from({ length: 26 }, (_, index) => ({
      id: id(index),
      app_store_id: String(index),
      name,
    })).reverse();
    await sql`insert into apps ${sql(apps, 'id', 'app_store_id', 'name')}`;
    await sql`insert into apps (app_store_id, name) values ('decoy', 'Z unrelated after the boundary')`;

    const searchTerm = '\\"beta", (test)%_';
    const first = await fetchAppsPage(client, { searchTerm });
    expect(first.apps.map(app => app.id)).toEqual(Array.from({ length: 24 }, (_, index) => id(index)));
    expect(first.totalCount).toBe(26);
    expect(first.nextCursor).toEqual({ name, id: id(23), pending: true });
    const second = await fetchAppsPage(client, {
      searchTerm,
      after: first.nextCursor,
    });
    expect(second.apps.map(app => app.id)).toEqual([id(24), id(25)]);
    expect(second.totalCount).toBe(26);
    expect(second.nextCursor).toBeNull();
  });

  it.each([0, 1, null])('continues tier filter %s after an earlier app leaves it', async tier => {
    const apps = Array.from({ length: 26 }, (_, index) => ({
      app_store_id: String(index),
      name: `Tier fixture ${String(index).padStart(2, '0')}`,
    }));
    const [user] = await sql`insert into users (email) values ('tier@example.test')
      on conflict (email) do update set email = excluded.email returning id`;
    await sql`insert into apps ${sql(apps, 'app_store_id', 'name')}`;
    if (tier !== null) {
      await sql`insert into tiers (app_id, assigned_by, tier) select id, ${user.id}, ${tier} from apps`;
    }
    // Sorted first by name, so a decoy that matched the filter would displace the fixtures.
    if (tier !== null) {
      await sql`insert into apps (app_store_id, name) values ('decoy-pending', 'A decoy waiting for review')`;
    }
    const [reviewed] = await sql`insert into apps (app_store_id, name) values ('decoy-reviewed', 'A decoy without tier')
      returning id`;
    await sql`insert into tiers (app_id, assigned_by, tier) values (${reviewed.id}, ${user.id}, ${tier === 0 ? 3 : 0})`;

    const first = await fetchAppsPage(client, { tier });
    expect(first.apps.map(app => app.name)).toEqual(apps.slice(0, 24).map(app => app.name));
    expect(first.totalCount).toBe(26);
    if (tier === null) {
      await sql`insert into tiers (app_id, assigned_by, tier) values (${first.apps[0].id}, ${user.id}, 2)`;
    } else {
      await sql`update tiers set tier = 2 where app_id = ${first.apps[0].id}`;
    }

    const second = await fetchAppsPage(client, {
      tier,
      after: first.nextCursor,
    });
    expect(second.apps.map(app => app.name)).toEqual(['Tier fixture 24', 'Tier fixture 25']);
    expect(second.apps.map(app => app.tier)).toEqual([tier, tier]);
    expect(second.totalCount).toBe(25);
    expect(second.nextCursor).toBeNull();
  });

  it('counts reviewed tiers for the ranking and leaves out apps waiting for review', async () => {
    const [user] = await sql`insert into users (email) values ('count@example.test')
      on conflict (email) do update set email = excluded.email returning id`;
    const rows = await sql`insert into apps (app_store_id, name) values
      ('first', 'First'), ('none', 'Reviewed without tier'), ('pending', 'Waiting') returning id, app_store_id`;
    const id = (appStoreId: string) => rows.find(row => row.app_store_id === appStoreId)!.id;
    await sql`insert into tiers (app_id, assigned_by, tier) values
      (${id('first')}, ${user.id}, 1), (${id('none')}, ${user.id}, 0)`;

    expect(await fetchTierCounts(client)).toEqual({ 1: 1, 2: 0, 3: 0, 0: 1 });
    expect((await fetchAppsPage(client, { tier: null })).apps.map(app => app.name)).toEqual(['Waiting']);
  });
});
