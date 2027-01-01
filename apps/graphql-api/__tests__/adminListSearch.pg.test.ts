import 'reflect-metadata';
import { PostgresqlCompanyRepository } from '@darun/companies-datasource';
import { GetAdminCompanyPage } from '@darun/companies-domain';
import { CompanyQueryResolver } from '@darun/companies-feature/server';
import { PostgresqlMagazineRepository } from '@darun/magazines-datasource';
import { GetAdminMagazinePage } from '@darun/magazines-domain';
import { MagazineQueryResolver } from '@darun/magazines-feature/server';
import { PostgresqlProductRepository } from '@darun/products-datasource';
import { GetAdminProductPage } from '@darun/products-domain';
import { ProductQueryResolver } from '@darun/products-feature/server';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';
import { postgresqlMagazineProductCatalog } from '../src/adapters/PostgresqlMagazineProductCatalog';

const url = process.env['ADMIN_LIST_SEARCH_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;

type Connection = {
  totalCount: number;
  edges: { cursor: string; node: { id: string } }[];
  pageInfo: { hasNextPage: boolean; hasPreviousPage: boolean; endCursor: string | null };
};

const productsQuery = `
  query($query: String, $status: AdminProductStatus, $sort: AdminListSort, $first: Int, $after: String) {
    list: adminProducts(query: $query, status: $status, sort: $sort, first: $first, after: $after) {
      totalCount
      edges { cursor node { id } }
      pageInfo { hasNextPage hasPreviousPage endCursor }
    }
  }
`;
const companiesQuery = `
  query($query: String, $first: Int, $after: String) {
    list: adminCompanies(query: $query, first: $first, after: $after) {
      totalCount
      edges { cursor node { id } }
      pageInfo { hasNextPage hasPreviousPage endCursor }
    }
  }
`;
const magazinesQuery = `
  query($query: String, $status: AdminMagazineStatus, $first: Int, $after: String) {
    list: adminMagazines(query: $query, status: $status, first: $first, after: $after) {
      totalCount
      edges { cursor node { id } }
      pageInfo { hasNextPage hasPreviousPage endCursor }
    }
  }
`;

suite('관리자 서비스·기업·매거진 목록의 검색·필터·정렬 (ADMIN_LIST_SEARCH_TEST_DATABASE_URL 필요)', () => {
  let sql: ReturnType<typeof postgres>;
  let server: ReturnType<typeof createServer>;
  let statements: string[] = [];

  beforeAll(async () => {
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_admin_list_search') {
      throw new Error('Requires isolated local darun_admin_list_search database');
    }
    vi.stubEnv('CURSOR_SIGNATURE_SECRET', 'admin-list-search-fixture-only');
    sql = postgres(url!, { connect_timeout: 5, max: 3 });
    await migrate(drizzle(sql), { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    const db = drizzle(sql, { logger: { logQuery: query => statements.push(query) } });
    const products = Object.assign(Object.create(ProductQueryResolver.prototype), {
      getAdminProductPageUseCase: new GetAdminProductPage(new PostgresqlProductRepository(db)),
    });
    const companies = Object.assign(Object.create(CompanyQueryResolver.prototype), {
      getAdminCompanyPageUseCase: new GetAdminCompanyPage(new PostgresqlCompanyRepository(db)),
    });
    const magazines = Object.assign(Object.create(MagazineQueryResolver.prototype), {
      getAdminMagazinePageUseCase: new GetAdminMagazinePage(
        new PostgresqlMagazineRepository(db, postgresqlMagazineProductCatalog)
      ),
    });
    const resolvers = new Map<unknown, unknown>([
      [ProductQueryResolver, products],
      [CompanyQueryResolver, companies],
      [MagazineQueryResolver, magazines],
    ]);
    server = createServer({
      options: {
        resolvers: [ProductQueryResolver, CompanyQueryResolver, MagazineQueryResolver],
        container: { get: target => resolvers.get(target) },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 30_000);

  beforeEach(async () => {
    await sql`truncate products, companies, magazines cascade`;
    statements = [];
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await server?.stop();
    await sql?.end({ timeout: 5 });
  });

  async function run(query: string, variables: Record<string, unknown> = {}, role: 'admin' | 'user' = 'admin') {
    const result = await server.executeOperation<{ list: Connection }>(
      { query, variables },
      { contextValue: { getRoles: async () => (role === 'admin' ? [AuthRole.Admin] : []) } }
    );
    if (result.body.kind !== 'single') throw new Error('Expected single result');
    return result.body.singleResult;
  }

  async function list(query: string, variables: Record<string, unknown> = {}) {
    const result = await run(query, variables);
    expect(result.errors).toBeUndefined();
    return result.data!.list;
  }

  const ids = (connection: Connection) => connection.edges.map(edge => edge.node.id);

  it('관리자가 아니면 SQL을 실행하기 전에 세 목록을 거절한다', async () => {
    for (const query of [productsQuery, companiesQuery, magazinesQuery]) {
      expect((await run(query, {}, 'user')).errors).toHaveLength(1);
    }
    expect(statements).toEqual([]);
  });

  it('서비스: 이름·slug 검색과 공개 상태를 함께 적용하고 %·_를 글자 그대로 찾는다', async () => {
    await sql`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused, created_at)
      values
        ('p-draft', 'notion-draft', 'Notion 초안', '', '', null, false, '2026-01-01'),
        ('p-live', 'notion-live', 'Notion', '', '', '2026-01-02', false, '2026-01-02'),
        ('p-paused', 'paused', 'Notion 100%_', '', '', '2026-01-03', true, '2026-01-03'),
        ('p-other', 'figma', 'Figma 100X', '', '', '2026-01-04', false, '2026-01-04')`;

    expect(ids(await list(productsQuery))).toEqual(['p-other', 'p-paused', 'p-live', 'p-draft']);
    expect(ids(await list(productsQuery, { query: 'notion' }))).toEqual(['p-paused', 'p-live', 'p-draft']);
    expect(ids(await list(productsQuery, { query: 'NOTION-L' }))).toEqual(['p-live']);
    expect(ids(await list(productsQuery, { query: '100%_' }))).toEqual(['p-paused']);
    expect(ids(await list(productsQuery, { status: 'DRAFT' }))).toEqual(['p-draft']);
    expect(ids(await list(productsQuery, { status: 'PUBLISHED' }))).toEqual(['p-other', 'p-live']);
    expect(ids(await list(productsQuery, { status: 'PAUSED', query: '   ' }))).toEqual(['p-paused']);
    expect((await list(productsQuery, { query: 'notion', status: 'PUBLISHED' })).totalCount).toBe(1);
  });

  it('서비스: 띄어쓰기가 달라도 이름으로 찾고 전체 건수와 다음 쪽에도 같은 조건을 쓴다', async () => {
    await sql`insert into products (id, slug, name, summary, logo_url, created_at)
      values
        ('p-map', 'naver-map', '네이버 지도 (Naver Map)', '', '', '2026-01-01'),
        ('p-bank', 'kakao-bank', '카카오뱅크 (Kakao Bank)', '', '', '2026-01-02'),
        ('p-beta', 'naver-map-beta', '네이버지도 베타', '', '', '2026-01-03'),
        ('p-naver', 'naver', '네이버', '', '', '2026-01-04'),
        ('p-literal', 'literal', '할인 100 %_ 도구', '', '', '2026-01-05')`;

    for (const query of ['네이버지도', '네이버 지도', '네 이버지 도']) {
      const first = await list(productsQuery, { query, first: 1 });
      expect(first.totalCount).toBe(2);
      expect(ids(first)).toEqual(['p-beta']);
      const second = await list(productsQuery, { query, first: 1, after: first.pageInfo.endCursor });
      expect(second.totalCount).toBe(2);
      expect(ids(second)).toEqual(['p-map']);
      expect(second.pageInfo.hasNextPage).toBe(false);
    }
    expect(ids(await list(productsQuery, { query: '카카오 뱅크' }))).toEqual(['p-bank']);
    expect(ids(await list(productsQuery, { query: '지도 네이버' }))).toEqual([]);
    expect(ids(await list(productsQuery, { query: '100%_' }))).toEqual(['p-literal']);
    expect(ids(await list(productsQuery, { query: '%' }))).toEqual(['p-literal']);
  });

  it('서비스: 줄바꿈하지 않는 공백으로 등록된 이름도 찾는다', async () => {
    await sql`insert into products (id, slug, name, summary, logo_url)
      values ('p-map', 'naver-map', ${'네이버\u00a0지도'}, '', '')`;
    for (const query of ['네이버\u00a0지도', '네이버 지도', '네이버지도']) {
      expect(ids(await list(productsQuery, { query })), query).toEqual(['p-map']);
    }
  });

  it('서비스: 최근 수정순은 마이크로초까지 같은 시각을 ID로 이어 붙여 중복·누락 없이 순회한다', async () => {
    await sql`insert into products (id, slug, name, summary, logo_url, created_at, updated_at)
      select 'p-' || lpad(i::text, 3, '0'), 'service-' || i, 'Service ' || i, '', '',
        '2026-01-01'::timestamp + i * interval '1 minute',
        case when i % 3 = 0 then '2026-02-01 00:00:00.000001'::timestamp else '2026-01-15'::timestamp + i * interval '1 microsecond' end
      from generate_series(1, 30) i`;
    await sql`update products set updated_at = null where id = 'p-001'`;

    const seen: string[] = [];
    let after: string | null = null;
    for (let page = 0; page < 10; page++) {
      const connection = await list(productsQuery, { sort: 'RECENTLY_UPDATED', first: 7, after });
      expect(connection.totalCount).toBe(30);
      expect(connection.pageInfo.hasPreviousPage).toBe(false);
      seen.push(...ids(connection));
      after = connection.pageInfo.endCursor;
      if (!connection.pageInfo.hasNextPage) break;
    }
    const tied = Array.from({ length: 10 }, (_, i) => `p-${String(30 - i * 3).padStart(3, '0')}`);
    const rest = Array.from({ length: 30 }, (_, i) => 30 - i)
      .filter(n => n % 3 !== 0 && n !== 1)
      .map(n => `p-${String(n).padStart(3, '0')}`);
    expect(seen).toEqual([...tied, ...rest, 'p-001']);
  });

  it('서비스: 다른 검색어·필터·정렬로 만든 cursor와 범위 밖의 개수·검색어를 거절한다', async () => {
    await sql`insert into products (id, slug, name, summary, logo_url)
      values ('p-1', 'a', 'A', '', ''), ('p-2', 'b', 'B', '', '')`;
    const first = await list(productsQuery, { first: 1 });
    expect(first.pageInfo.hasNextPage).toBe(true);
    for (const variables of [
      { first: 1, after: first.pageInfo.endCursor, sort: 'RECENTLY_UPDATED' },
      { first: 1, after: first.pageInfo.endCursor, status: 'DRAFT' },
      { first: 1, after: first.pageInfo.endCursor, query: 'a' },
    ]) {
      expect((await run(productsQuery, variables)).errors?.[0]?.extensions?.code).toBe('pagination/invalid-cursor');
    }
    for (const variables of [{ first: 0 }, { first: 101 }, { query: 'x'.repeat(101) }, { query: 'a\0' }]) {
      expect((await run(productsQuery, variables)).errors?.[0]?.extensions?.code).toBe(
        'pagination/invalid-connection-args'
      );
    }
  });

  it('기업: 이름 검색 결과를 최근 등록순으로 나눠 주고 병합된 기업도 목록에 둔다', async () => {
    await sql`insert into companies (id, name, address, type, created_at)
      values
        ('c-1', '토스 주식회사', '서울', '법인', '2026-01-01'),
        ('c-2', '토스페이먼츠', '서울', '법인', '2026-01-02'),
        ('c-3', '네이버', '성남', '법인', '2026-01-03'),
        ('c-4', '토스_랩', '서울', '법인', '2026-01-02')`;
    await sql`insert into company_merges (source_id, target_id, request_id, preview_revision, source_facts, moved_products, actor_id)
      values ('c-1', 'c-2', gen_random_uuid(), 'r1', '{"name":"토스 주식회사","address":"서울","type":"법인"}', '[]', 'admin')`;

    const first = await list(companiesQuery, { query: '토스', first: 2 });
    expect(first.totalCount).toBe(3);
    expect(ids(first)).toEqual(['c-4', 'c-2']);
    const second = await list(companiesQuery, { query: '토스', first: 2, after: first.pageInfo.endCursor });
    expect(ids(second)).toEqual(['c-1']);
    expect(second.pageInfo.hasNextPage).toBe(false);
    expect(ids(await list(companiesQuery, { query: '토스_' }))).toEqual(['c-4']);
  });

  it('기업: 법인 표기와 띄어쓰기가 달라도 찾고 전체 건수와 다음 쪽에도 같은 조건을 쓴다', async () => {
    await sql`insert into companies (id, name, address, type, created_at)
      values
        ('c-1', '(주)비바리퍼블리카', '서울', '법인', '2026-01-01'),
        ('c-2', '비바 리퍼블리카 유한회사', '서울', '법인', '2026-01-02'),
        ('c-3', '주식회사 카카오', '제주', '법인', '2026-01-03')`;

    for (const query of ['㈜비바리퍼블리카', '주식회사 비바리퍼블리카', '비바리퍼블리카 주식회사']) {
      const first = await list(companiesQuery, { query, first: 1 });
      expect(first.totalCount).toBe(2);
      expect(ids(first)).toEqual(['c-2']);
      expect(ids(await list(companiesQuery, { query, first: 1, after: first.pageInfo.endCursor }))).toEqual(['c-1']);
    }
    expect(ids(await list(companiesQuery, { query: '주식회사' }))).toEqual(['c-3']);
  });

  it('매거진: 제목 검색과 발행 상태를 함께 적용하고 본문은 요청할 때만 읽는다', async () => {
    await sql`insert into magazines (id, slug, title, content, background_image_url, author_id, published_at, created_at)
      values
        ('m-1', 'one', '노션 대안 정리', '<p>본문</p>', '', 'author', '2026-01-05', '2026-01-01'),
        ('m-2', 'two', '노션 쓰는 법', '<p>본문</p>', '', 'author', null, '2026-01-02'),
        ('m-3', 'three', '피그마 정리', '<p>본문</p>', '', 'author', null, '2026-01-03')`;

    expect(ids(await list(magazinesQuery, { query: '노션' }))).toEqual(['m-2', 'm-1']);
    expect(ids(await list(magazinesQuery, { status: 'DRAFT' }))).toEqual(['m-3', 'm-2']);
    expect(ids(await list(magazinesQuery, { status: 'PUBLISHED', query: '노션' }))).toEqual(['m-1']);
    expect(statements.some(statement => /"content"/.test(statement.split(' from ')[0] ?? ''))).toBe(false);
  });
});
