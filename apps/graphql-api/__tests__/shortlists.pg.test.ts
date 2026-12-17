import 'reflect-metadata';
import type { ApolloServer } from '@apollo/server';
import { createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import type { Sql } from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { PostgresqlShortlists } from '../src/adapters/PostgresqlShortlists';
import { ShortlistsResolver } from '../src/app/graphql/Shortlists.resolver';
import { adminRequests, openTestDatabase } from './adminGraphql.fixture';

const url = process.env['SHORTLIST_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;
const badInput = { extensions: { code: 'BAD_USER_INPUT' } };
const nul = String.fromCharCode(0);

const shortlistFields = 'viewToken canAdd items { slug name reason }';
const createShortlist = `mutation($slugs: [String!]!) { createShortlist(slugs: $slugs) }`;
const readShortlist = `query($shareToken: String!) { shortlist(shareToken: $shareToken) { ${shortlistFields} } }`;
const addShortlistItem = `mutation($shareToken: String!, $slug: String!, $shortlistReason: String!) {
  addShortlistItem(shareToken: $shareToken, slug: $slug, shortlistReason: $shortlistReason)
}`;

type Shortlist = {
  viewToken: string;
  canAdd: boolean;
  items: { slug: string; name: string; reason: string | null }[];
};

suite('공유 비교 후보 목록의 토큰 권한과 추가 규칙', () => {
  let sql: Sql;
  let server: ApolloServer;

  beforeAll(async () => {
    sql = openTestDatabase(url!, 'darun_shortlists');
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    const resolver = new ShortlistsResolver(new PostgresqlShortlists(db));
    server = createServer({
      options: {
        resolvers: [ShortlistsResolver],
        container: { get: () => resolver },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 30_000);

  beforeEach(async () => {
    await sql`delete from shortlist_items`;
    await sql`delete from shortlists`;
    await sql`delete from products`;
    await sql`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused) values
      ('product-a', 'alpha-tool', '알파 도구', '', '', '2026-01-01', false),
      ('product-b', 'beta-tool', '베타 도구', '', '', '2026-01-01', false),
      ('product-c', 'gamma-tool', '감마 도구', '', '', '2026-01-01', false),
      ('product-d', 'delta-tool', '델타 도구', '', '', '2026-01-01', false),
      ('product-hidden', 'hidden-tool', '숨긴 상품', '', '', '2026-01-01', true),
      ('product-draft', 'draft-tool', '초안 상품', '', '', null, false)`;
  });

  afterAll(async () => {
    await server?.stop();
    await sql?.end({ timeout: 5 });
  });

  const { execute, data } = adminRequests(() => server);
  const createList = async (...slugs: string[]) => {
    const result = (await data(createShortlist, { slugs })) as { createShortlist: string };
    return result.createShortlist;
  };
  const readList = async (shareToken: string) => {
    const result = (await data(readShortlist, { shareToken })) as { shortlist: Shortlist | null };
    return result.shortlist;
  };
  const add = async (shareToken: string, slug: string, shortlistReason: string) => {
    const result = (await data(addShortlistItem, { shareToken, slug, shortlistReason })) as {
      addShortlistItem: boolean;
    };
    return result.addShortlistItem;
  };

  it('추가 토큰에서 열람 토큰을 파생하고 DB에는 해시만 남긴다', async () => {
    const addToken = await createList('alpha-tool', 'beta-tool');
    expect(addToken).toMatch(/^[a-f0-9]{64}$/);
    const { viewToken } = (await readList(addToken))!;
    expect(viewToken).not.toBe(addToken);

    const [stored] = await sql`select add_token_hash, view_token_hash from shortlists`;
    expect(stored.add_token_hash).not.toBe(addToken);
    expect(stored.view_token_hash).not.toBe(addToken);
    expect(stored.add_token_hash).not.toBe(viewToken);
    expect(stored.view_token_hash).not.toBe(viewToken);

    const asOwner = await readList(addToken);
    expect(asOwner).toEqual({
      viewToken,
      canAdd: true,
      items: [
        { slug: 'alpha-tool', name: '알파 도구', reason: null },
        { slug: 'beta-tool', name: '베타 도구', reason: null },
      ],
    });
    expect(await readList(viewToken)).toEqual({ ...asOwner, canAdd: false });
    expect(await readList('f'.repeat(64))).toBeNull();
  });

  it('열람 토큰과 다른 토큰으로는 후보를 추가할 수 없다', async () => {
    const addToken = await createList('alpha-tool', 'beta-tool');
    const { viewToken } = (await readList(addToken))!;
    const forged = { shareToken: viewToken, slug: 'gamma-tool', shortlistReason: '이유' };
    expect((await execute(addShortlistItem, forged)).errors).toMatchObject([badInput]);
    expect((await execute(addShortlistItem, { ...forged, shareToken: 'f'.repeat(64) })).errors).toMatchObject([
      badInput,
    ]);
    expect((await readList(addToken))?.items).toHaveLength(2);
  });

  it('같은 후보 재전송은 거절하고 처음 이유를 유지한다', async () => {
    const addToken = await createList('alpha-tool', 'beta-tool');
    expect(await add(addToken, 'gamma-tool', '  첫 번째 이유  ')).toBe(true);
    expect(await add(addToken, 'gamma-tool', '바꾼 이유')).toBe(false);
    expect((await readList(addToken))?.items[2]).toEqual({
      slug: 'gamma-tool',
      name: '감마 도구',
      reason: '첫 번째 이유',
    });
  });

  it('목록/상품 유일성과 상품 ID 외래 키를 DB가 강제한다', async () => {
    const addToken = await createList('alpha-tool', 'beta-tool');
    const [list] = await sql`select id from shortlists`;
    await expect(
      sql`insert into shortlist_items (shortlist_id, product_id, reason) values (${list.id}, 'product-a', '중복')`
    ).rejects.toThrow();
    await expect(
      sql`insert into shortlist_items (shortlist_id, product_id, reason) values (${list.id}, 'product-none', '없는 상품')`
    ).rejects.toThrow();
    await sql`insert into shortlist_items (shortlist_id, product_id) values (${list.id}, 'product-c')`;
    expect((await readList(addToken))?.items.map(item => item.slug)).toEqual(['alpha-tool', 'beta-tool', 'gamma-tool']);
  });

  it('동시에 다른 후보 두 개를 목록 행 잠금으로 모두 보존한다', async () => {
    const addToken = await createList('alpha-tool', 'beta-tool');
    const [first, second] = await Promise.all([
      add(addToken, 'gamma-tool', '감마 이유'),
      add(addToken, 'delta-tool', '델타 이유'),
    ]);
    expect([first, second]).toEqual([true, true]);

    const items = (await readList(addToken))?.items ?? [];
    expect(items).toHaveLength(4);
    expect(items.slice(0, 2)).toEqual([
      { slug: 'alpha-tool', name: '알파 도구', reason: null },
      { slug: 'beta-tool', name: '베타 도구', reason: null },
    ]);
    expect(items.slice(2)).toEqual(
      expect.arrayContaining([
        { slug: 'gamma-tool', name: '감마 도구', reason: '감마 이유' },
        { slug: 'delta-tool', name: '델타 도구', reason: '델타 이유' },
      ])
    );
  });

  it('초안과 공개 중지 상품으로 목록을 만들거나 추가하지 못한다', async () => {
    for (const slugs of [
      ['alpha-tool', 'draft-tool'],
      ['alpha-tool', 'hidden-tool'],
    ]) {
      expect((await execute(createShortlist, { slugs })).errors).toMatchObject([badInput]);
    }
    const addToken = await createList('alpha-tool', 'beta-tool');
    for (const slug of ['draft-tool', 'hidden-tool', 'missing-tool']) {
      expect(
        (await execute(addShortlistItem, { shareToken: addToken, slug, shortlistReason: '이유' })).errors
      ).toMatchObject([badInput]);
    }
    expect((await readList(addToken))?.items).toHaveLength(2);
  });

  it('공개를 중지한 상품은 목록에서 숨기고 다시 추가할 수 없다', async () => {
    const addToken = await createList('alpha-tool', 'beta-tool');
    await sql`update products set visibility_paused = true where slug = 'beta-tool'`;
    expect((await readList(addToken))?.items).toEqual([{ slug: 'alpha-tool', name: '알파 도구', reason: null }]);
    expect(
      (await execute(addShortlistItem, { shareToken: addToken, slug: 'beta-tool', shortlistReason: '이유' })).errors
    ).toMatchObject([badInput]);
  });

  it('목록당 후보 12개까지만 추가한다', async () => {
    await sql`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused)
      select 'extra-' || n::text, 'extra-' || n::text, '여분 ' || n::text, '', '', '2026-01-01', false
      from generate_series(1, 11) as n`;
    const addToken = await createList('alpha-tool', 'beta-tool');
    for (let n = 1; n <= 10; n += 1) {
      expect(await add(addToken, `extra-${n}`, `여분 이유 ${n}`)).toBe(true);
    }
    expect(
      (await execute(addShortlistItem, { shareToken: addToken, slug: 'extra-11', shortlistReason: '초과' })).errors
    ).toMatchObject([badInput]);
    expect((await readList(addToken))?.items).toHaveLength(12);
  });

  it('이유와 후보 입력을 검증하고 공백을 정리한다', async () => {
    const addToken = await createList('alpha-tool', 'beta-tool');
    for (const shortlistReason of ['', '   ', 'a'.repeat(161), `이유${nul}`, '줄\n바꿈']) {
      expect(
        (await execute(addShortlistItem, { shareToken: addToken, slug: 'gamma-tool', shortlistReason })).errors
      ).toMatchObject([badInput]);
    }
    for (const slug of ['', 'x'.repeat(101), `상품${nul}`, 'Alpha-Tool', 'alpha tool']) {
      expect(
        (await execute(addShortlistItem, { shareToken: addToken, slug, shortlistReason: '이유' })).errors
      ).toMatchObject([badInput]);
    }
    expect(await add(addToken, 'gamma-tool', ` ${'이'.repeat(160)} `)).toBe(true);
    expect((await readList(addToken))?.items[2]?.reason).toBe('이'.repeat(160));

    for (const slugs of [['alpha-tool'], ['alpha-tool', 'alpha-tool'], ['alpha-tool', 'beta-tool', 'gamma-tool']]) {
      expect((await execute(createShortlist, { slugs })).errors).toMatchObject([badInput]);
    }
  });
});
