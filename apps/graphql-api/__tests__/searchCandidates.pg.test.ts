import 'reflect-metadata';
import type { ApolloServer } from '@apollo/server';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres, { type Sql } from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { PostgresqlSearchCandidates } from '../src/adapters/PostgresqlSearchCandidates';
import { AdminSearchCandidatesResolver } from '../src/app/graphql/AdminSearchCandidates.resolver';

const url = process.env['SEARCH_CANDIDATES_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;
const adminFields = 'term productId productName';
const readCandidates = `query { adminSearchCandidates { ${adminFields} } }`;
const saveCandidate = `mutation($term: String!, $productId: ID) {
  saveSearchCandidate(term: $term, productId: $productId) { ${adminFields} }
}`;
const unauthorized = { extensions: { code: 'UNAUTHORIZED' } };
const badInput = { extensions: { code: 'BAD_USER_INPUT' } };
const nul = String.fromCharCode(0);

suite('반복된 0건 검색어 후보의 분류 저장과 GraphQL 범위', () => {
  let sql: Sql;
  let server: ApolloServer;

  beforeAll(async () => {
    const target = new URL(url!);
    if (
      !['postgres:', 'postgresql:'].includes(target.protocol) ||
      target.hostname !== '127.0.0.1' ||
      target.pathname !== '/darun_search_candidates' ||
      target.search ||
      target.hash
    ) {
      throw new Error(
        'SEARCH_CANDIDATES_TEST_DATABASE_URL에는 격리된 로컬 darun_search_candidates DB를 지정해 주세요.'
      );
    }
    sql = postgres(target.href, { connect_timeout: 5 });
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    const resolver = new AdminSearchCandidatesResolver(new PostgresqlSearchCandidates(db));
    server = createServer({
      options: {
        resolvers: [AdminSearchCandidatesResolver],
        container: { get: () => resolver },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 30_000);

  beforeEach(async () => {
    await sql`delete from search_candidates`;
    await sql`delete from products`;
    await sql`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused) values
      ('product-note', 'note-tool', '노트 도구', '', '', '2026-01-01', false),
      ('product-wiki', 'wiki-tool', '위키 도구', '', '', '2026-01-01', false),
      ('product-hidden', 'hidden-tool', '숨긴 상품', '', '', '2026-01-01', true),
      ('product-draft', 'draft-tool', '초안 상품', '', '', null, false)`;
  });

  afterAll(async () => {
    await server?.stop();
    await sql?.end({ timeout: 5 });
  });

  async function execute(query: string, variables: Record<string, unknown>, admin = false) {
    const result = await server.executeOperation(
      { query, variables },
      {
        contextValue: { getRoles: async () => (admin ? [AuthRole.Admin] : []) },
      }
    );
    if (result.body.kind !== 'single') throw new Error('단일 GraphQL 결과가 필요합니다.');
    return result.body.singleResult;
  }

  async function data(query: string, variables: Record<string, unknown>, admin = false) {
    const result = await execute(query, variables, admin);
    expect(result.errors).toBeUndefined();
    return result.data;
  }

  const save = (term: string, productId?: string | null) =>
    data(saveCandidate, productId === undefined ? { term } : { term, productId }, true);
  const read = () => data(readCandidates, {}, true);

  it('저장과 재조회는 정규화한 키와 현재 상품 이름을 반환한다', async () => {
    expect(await read()).toEqual({ adminSearchCandidates: [] });

    expect(await save('  Wi-Fi  ')).toEqual({
      saveSearchCandidate: { term: 'wi-fi', productId: null, productName: null },
    });
    expect(await save('WIKI Tool')).toEqual({
      saveSearchCandidate: { term: 'wikitool', productId: null, productName: null },
    });

    const decomposed = '한글'.normalize('NFD');
    expect(decomposed).not.toBe('한글');
    expect(await save(` ${decomposed} `)).toEqual({
      saveSearchCandidate: { term: '한글', productId: null, productName: null },
    });

    expect(await save('wi-fi', 'product-note')).toEqual({
      saveSearchCandidate: { term: 'wi-fi', productId: 'product-note', productName: '노트 도구' },
    });
    await sql`update products set name = '노트 도구 Pro' where id = 'product-note'`;
    expect(await read()).toEqual({
      adminSearchCandidates: [
        { term: 'wi-fi', productId: 'product-note', productName: '노트 도구 Pro' },
        { term: 'wikitool', productId: null, productName: null },
        { term: '한글', productId: null, productName: null },
      ],
    });
  });

  it('같은 키의 표기를 다시 읽고 무관한 표현으로 덮어쓰지 않는다', async () => {
    const query = 'mutation($phrases:[String!]!){ saveSearchCandidate(term:"팀위키", phrases:$phrases){term} }';
    const phrases = ['팀 위키', '팀위키'];
    await data(query, { phrases }, true);
    expect((await execute(query, { phrases: ['달력'] }, true)).errors).toMatchObject([badInput]);
    expect(await data('query { adminSearchCandidates { term phrases } }', {}, true)).toEqual({
      adminSearchCandidates: [{ term: '팀위키', phrases }],
    });
  });

  it('두 편집자가 다른 표기를 동시에 추가해도 앞서 저장한 표기와 새 표기를 한 번씩 보존한다', async () => {
    const query = 'mutation($phrases:[String!]!){ saveSearchCandidate(term:"wiki", phrases:$phrases){phrases} }';
    await data(query, { phrases: ['Wiki'] }, true);
    await Promise.all(['WI KI', 'wiki'].map(phrase => data(query, { phrases: ['Wiki', phrase] }, true)));
    const result = await data('query { adminSearchCandidates { term phrases } }', {}, true);
    expect(result).toEqual({
      adminSearchCandidates: [{ term: 'wiki', phrases: expect.arrayContaining(['Wiki', 'WI KI', 'wiki']) }],
    });
    expect(result).toHaveProperty('adminSearchCandidates.0.phrases.length', 3);
  });

  it('중복 저장은 같은 키 한 행을 원자적으로 재분류한다', async () => {
    await save('위키', 'product-note');
    expect(await save('위키', 'product-wiki')).toEqual({
      saveSearchCandidate: { term: '위키', productId: 'product-wiki', productName: '위키 도구' },
    });
    expect(await save('  위 키 ')).toEqual({
      saveSearchCandidate: { term: '위키', productId: null, productName: null },
    });
    expect(await read()).toEqual({
      adminSearchCandidates: [{ term: '위키', productId: null, productName: null }],
    });

    expect(await save('위키', 'product-note')).toEqual({
      saveSearchCandidate: { term: '위키', productId: 'product-note', productName: '노트 도구' },
    });
    expect(await read()).toEqual({
      adminSearchCandidates: [{ term: '위키', productId: 'product-note', productName: '노트 도구' }],
    });
  });

  it('비관리자는 조회와 저장을 할 수 없다', async () => {
    expect((await execute(readCandidates, {})).errors).toMatchObject([unauthorized]);
    expect((await execute(saveCandidate, { term: '노트' })).errors).toMatchObject([unauthorized]);
    expect(await read()).toEqual({ adminSearchCandidates: [] });
  });

  it('비공개 상품과 없는 상품 연결을 거절한다', async () => {
    for (const productId of ['product-hidden', 'product-draft', 'product-missing']) {
      expect((await execute(saveCandidate, { term: '노트', productId }, true)).errors).toMatchObject([badInput]);
    }
    expect(await read()).toEqual({ adminSearchCandidates: [] });
  });

  it('잘못된 검색어와 상품 식별자를 거절한다', async () => {
    for (const term of ['', '   ', 'a'.repeat(201), `검색어${nul}`, '줄\n바꿈', '탭\t문자']) {
      expect((await execute(saveCandidate, { term }, true)).errors).toMatchObject([badInput]);
    }
    for (const productId of ['', 'x'.repeat(27), `상품${nul}`]) {
      expect((await execute(saveCandidate, { term: '노트', productId }, true)).errors).toMatchObject([badInput]);
    }
    expect(await read()).toEqual({ adminSearchCandidates: [] });

    expect(await save('a'.repeat(200))).toEqual({
      saveSearchCandidate: { term: 'a'.repeat(200), productId: null, productName: null },
    });
  });

  it('상품 삭제를 막지 않고 저장한 분류를 유지한다', async () => {
    await save('위키', 'product-wiki');
    await sql`delete from products where id = 'product-wiki'`;
    expect(await read()).toEqual({
      adminSearchCandidates: [{ term: '위키', productId: 'product-wiki', productName: null }],
    });
  });
});
