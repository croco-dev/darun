import 'reflect-metadata';
import { PostgresqlCompanyRepository } from '@darun/companies-datasource';
import { GetAllCompanies, SearchCompany } from '@darun/companies-domain';
import { CompanyQueryResolver } from '@darun/companies-feature/server';
import type { Drizzle } from '@darun/provider-database';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import type * as GraphQL from 'graphql';
import postgres, { type Sql } from 'postgres';
import { buildSchemaSync } from 'type-graphql';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const { graphql } = createRequire(`${process.cwd()}/package.json`)('graphql') as typeof GraphQL;
const url = process.env.COMPANY_SEARCH_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite('회사 자동완성의 실제 SQL과 GraphQL (COMPANY_SEARCH_TEST_DATABASE_URL 필요)', () => {
  let client: Sql;
  let repository: PostgresqlCompanyRepository;
  let schema: GraphQL.GraphQLSchema;
  let queries: string[] = [];

  beforeAll(async () => {
    const target = new URL(url!);
    if (!['localhost', '127.0.0.1'].includes(target.hostname) || target.pathname !== '/darun_company_search') {
      throw new Error('Requires isolated local darun_company_search database');
    }
    client = postgres(url!, { max: 1, connect_timeout: 5, connection: { statement_timeout: 10000 } });
    await migrate(drizzle(client), { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    const db: Drizzle = drizzle(client, { logger: { logQuery: query => queries.push(query) } });
    repository = new PostgresqlCompanyRepository(db);
    const resolver = new CompanyQueryResolver(new GetAllCompanies(repository), new SearchCompany(repository));
    schema = buildSchemaSync({
      resolvers: [CompanyQueryResolver],
      container: { get: () => resolver },
      authChecker: ({ context }) => context.admin === true,
    });
  }, 30000);

  beforeEach(async () => {
    await client`truncate companies cascade`;
    queries = [];
  });

  afterAll(async () => {
    if (client) await client.end({ timeout: 5 });
  });

  const seed = async (rows: { id: string; name: string }[]) => {
    await client`insert into companies ${client(rows.map(row => ({ ...row, address: '서울', type: 'startup' })))}`;
  };
  const search = (query: string, first?: number | null, admin = true) =>
    graphql({
      schema,
      source: 'query($query: String!, $first: Int) { searchCompanies(query: $query, first: $first) { id name } }',
      variableValues: { query, ...(first === undefined ? {} : { first }) },
      contextValue: { admin },
    });

  it.each(['%', '_', '\\'])('%s 문자는 wildcard로 확장하지 않는다', async query => {
    await seed([
      { id: 'literal', name: `다${query}런` },
      { id: 'ordinary', name: '다런' },
      { id: 'other', name: '다른 회사' },
    ]);
    expect((await repository.findByName(query)).map(company => company.id)).toEqual(['literal']);
  });

  it('escape 문자와 wildcard가 연속되어도 검색어 그대로 찾는다', async () => {
    await seed([
      { id: 'literal', name: 'A\\%_B' },
      { id: 'wrong', name: 'A\\xxB' },
      { id: 'sql', name: "O'Reilly" },
    ]);
    expect((await repository.findByName('\\%_')).map(company => company.id)).toEqual(['literal']);
    expect((await repository.findByName("O'Reilly")).map(company => company.id)).toEqual(['sql']);
  });

  it('2000개 후보의 기본 응답을 SQL에서 20개로 제한하고 정확한 이름을 먼저 정렬한다', async () => {
    await seed([
      ...Array.from({ length: 2000 }, (_, index) => ({
        id: `partial-${String(1999 - index).padStart(4, '0')}`,
        name: `A Match ${String(index).padStart(4, '0')}`,
      })),
      { id: 'exact-b', name: 'Match' },
      { id: 'exact-a', name: 'Match' },
      { id: 'prefix', name: 'Match Prefix' },
    ]);
    // 기존 클라이언트처럼 first를 보내지 않는 문서도 계속 실행된다.
    const result = await graphql({
      schema,
      source: 'query { searchCompanies(query: "Match") { id name } }',
      contextValue: { admin: true },
    });
    expect(result.errors).toBeUndefined();
    const rows = result.data?.searchCompanies as { id: string; name: string }[];
    expect(rows).toHaveLength(20);
    expect(rows.slice(0, 4).map(row => row.id)).toEqual(['exact-a', 'exact-b', 'partial-1999', 'partial-1998']);
    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatch(/limit /i);
    const repeated = await search('  match  ', 50);
    expect(repeated.errors).toBeUndefined();
    expect(repeated.data?.searchCompanies).toHaveLength(50);
    expect((repeated.data?.searchCompanies as { id: string }[]).slice(0, 2).map(row => row.id)).toEqual([
      'exact-a',
      'exact-b',
    ]);
    expect((await search('Match', 1)).data?.searchCompanies).toEqual([{ id: 'exact-a', name: 'Match' }]);
    expect((await search('Match', null)).data?.searchCompanies).toHaveLength(20);
  });

  const names = async (query: string) => (await repository.findByName(query, 50)).map(company => company.name);

  it.each([
    '(주)비바리퍼블리카',
    '㈜비바리퍼블리카',
    '(주) 비바리퍼블리카',
    '주식회사 비바리퍼블리카',
    '비바리퍼블리카 주식회사',
    '비바 리퍼블리카',
    '유한회사 비바리퍼블리카',
    '비바리퍼블리카(유)',
  ])('법인 표기와 띄어쓰기가 달라도 등록된 회사를 찾는다: %s', async query => {
    await seed([
      { id: 'toss', name: '(주)비바리퍼블리카' },
      { id: 'other', name: '주식회사 카카오' },
    ]);
    expect(await names(query)).toEqual(['(주)비바리퍼블리카']);
  });

  it('입력과 똑같은 이름, 법인 표기를 뺀 이름이 같은 회사, 일부만 같은 회사 순으로 보여 준다', async () => {
    await seed([
      { id: 'financial', name: '네이버파이낸셜 주식회사' },
      { id: 'cloud', name: '(주)네이버클라우드' },
      { id: 'naver', name: '네이버(주)' },
    ]);
    expect((await names('네이버 주식회사'))[0]).toBe('네이버(주)');
    expect(await names('네이버 주식회사')).toHaveLength(3);
    await seed([{ id: 'naver-exact', name: '네이버 주식회사' }]);
    expect((await names('네이버 주식회사')).slice(0, 2)).toEqual(['네이버 주식회사', '네이버(주)']);
  });

  it('법인 표기만 입력하거나 표기를 쓰는 중이면 그 글자가 이름에 든 회사만 찾는다', async () => {
    await seed([
      { id: 'a', name: '주식회사 카카오' },
      { id: 'b', name: '네이버(주)' },
      { id: 'c', name: '구글코리아 유한회사' },
      { id: 'd', name: 'Notion Labs' },
    ]);
    expect(await names('주식회사')).toEqual(['주식회사 카카오']);
    expect(await names('주식')).toEqual(['주식회사 카카오']);
    expect(await names('(주)')).toEqual(['네이버(주)']);
    expect(await names('(주')).toEqual(['네이버(주)']);
    expect(await names('㈜')).toEqual([]);
  });

  it('법인 표기를 뺀 검색어의 %와 _도 글자 그대로 찾는다', async () => {
    await seed([
      { id: 'literal', name: '(주)할인 100%_' },
      { id: 'ordinary', name: '(주)할인 100점A' },
    ]);
    expect(await names('주식회사 100%_')).toEqual(['(주)할인 100%_']);
    expect(await names('㈜%')).toEqual(['(주)할인 100%_']);
  });

  it('통합된 이전 회사 이름도 법인 표기를 무시하고 찾아 지금 회사를 먼저 보여 준다', async () => {
    await seed([
      { id: 'current', name: '주식회사 하늘' },
      { id: 'former', name: '(주)바다소프트' },
      { id: 'partial', name: '가나바다소프트웨어' },
    ]);
    await client`insert into company_merges (source_id, target_id, request_id, preview_revision, source_facts, moved_products, actor_id)
      values ('former', 'current', gen_random_uuid(), 'r1', '{"name":"(주)바다소프트","address":"서울","type":"startup"}', '[]', 'admin')`;
    expect(await names('바다소프트 주식회사')).toEqual(['주식회사 하늘', '가나바다소프트웨어']);
  });

  it('저장소 직접 호출도 빈 입력과 잘못된 인자로 SELECT하지 않는다', async () => {
    expect(await repository.findByName('  ')).toEqual([]);
    await expect(repository.findByName('가'.repeat(101))).rejects.toThrow('company/invalid-search-args');
    for (const first of [0, 51, 1.5]) {
      await expect(repository.findByName('다런', first)).rejects.toThrow('company/invalid-search-args');
    }
    expect(queries).toEqual([]);
  });
});
