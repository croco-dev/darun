import 'reflect-metadata';
import { PostgresqlCompanyRepository } from '@darun/companies-datasource';
import { GetAllCompanies, GetCompany, SearchCompany } from '@darun/companies-domain';
import { CompanyQueryResolver } from '@darun/companies-feature/server';
import { PostgresqlProductRepository, PostgresqlProductTagRepository } from '@darun/products-datasource';
import { GetProduct, GetProductTags, GetPublishedProduct, RegisterProductCompany } from '@darun/products-domain';
import { ProductMutationResolver, ProductQueryResolver } from '@darun/products-feature/server';
import { DrizzleToken } from '@darun/provider-database';
import { PostgresqlTranslationRepository } from '@darun/translation-datasource';
import { TranslationService, computeSourceHash } from '@darun/translation-domain';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { print } from 'graphql';
import postgres from 'postgres';
import { Container } from 'typedi';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { OtherCompanyProductsDocument } from '../../../libs/__generated__/graphql';
import { PostgresqlCompanyMerges } from '../src/adapters/PostgresqlCompanyMerges';
import { AdminCompanyCorrectionsResolver } from '../src/app/graphql/AdminCompanyCorrections.resolver';
import { AdminCompanyMergesResolver } from '../src/app/graphql/AdminCompanyMerges.resolver';

const url = process.env['COMPANY_CORRECTION_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;
const detail = `
  query($id: ID!) {
    adminCompanyDetail(id: $id) {
      company { id name address startAt }
      version
      linkedProductRevision
      linkedProducts { slug publishedAt visibilityPaused }
      corrections { version actorId previous { name address } current { name address } memo referenceUrl correctedAt }
    }
  }
`;
const mutation = `
  mutation($input: CorrectAdminCompanyInput!) {
    correctAdminCompany(input: $input) {
      company { id name startAt }
      version
      correction { actorId correctedAt }
    }
  }
`;
const olderCorrections = `
  query($id: ID!, $beforeVersion: Int!) {
    adminCompanyOlderCorrections(id: $id, beforeVersion: $beforeVersion) {
      corrections { version memo referenceUrl }
      hasMore
    }
  }
`;
const publicProducts = `
  query {
    a: productBySlug(slug: "example-a") { id summary description ownedCompany { id name address startAt } }
    b: productBySlug(slug: "example-b") { id summary description ownedCompany { id name address startAt } }
  }
`;
const otherCompanyProducts = `
  query($slug: String!, $companyId: ID!) {
    productBySlug(slug: $slug) { ownedCompany { id name } }
    otherCompanyProducts(slug: $slug, companyId: $companyId) { slug }
  }
`;
const mergePreview = `
  query($sourceId: ID!, $targetId: ID!) {
    adminCompanyMergePreview(sourceId: $sourceId, targetId: $targetId) {
      revision source { id name } target { id name address }
      sourceProducts { id publishedAt visibilityPaused }
      targetProducts { id publishedAt visibilityPaused }
    }
  }
`;
const mergeCompanies = `
  mutation($input: MergeAdminCompaniesInput!) {
    mergeAdminCompanies(input: $input) {
      sourceId targetId actorId mergedAt sourceFacts { name address }
      movedProducts { id publishedAt visibilityPaused }
    }
  }
`;
const mergeReceipt = `
  query($id: ID!) { adminCompanyMergeReceipt(id: $id) { targetId actorId sourceFacts { name address } movedProducts { id } } }
`;
const registerCompany = `
  mutation($slug: String!, $companyId: ID!) {
    registerProductCompany(slug: $slug, input: { companyId: $companyId }) { product { id ownedCompanyId } }
  }
`;

suite('회사 정정의 GraphQL 및 PostgreSQL 계약', () => {
  let sql: ReturnType<typeof postgres>;
  let server: ReturnType<typeof createServer>;
  let rawMergeErrors: Error[];
  const id = 'company-a';
  const containerId = 'company-corrections-postgres-fixture';
  const fields = { id, expectedVersion: 0, name: '새 회사 이름', type: '주식회사', address: '기존 주소' };
  let input: typeof fields & { expectedLinkedProductRevision: string };

  beforeAll(async () => {
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_company_corrections') {
      throw new Error('Requires isolated local darun_company_corrections database');
    }
    sql = postgres(url!, { connect_timeout: 5, connection: { application_name: 'darun-company-operations' } });
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    const products = new PostgresqlProductRepository(db);
    const companyReader = new PostgresqlCompanyRepository(db);
    const getCompanyUseCase = new GetCompany(companyReader);
    const container = Container.of(containerId);
    container.set(DrizzleToken, db);
    const publicResolver = Object.assign(Object.create(ProductQueryResolver.prototype) as ProductQueryResolver, {
      getPublishedProductUseCase: new GetPublishedProduct(products),
      getCompanyUseCase,
      getProductTagsUseCase: new GetProductTags(new PostgresqlProductTagRepository(db)),
      productRepository: products,
      translationService: new TranslationService(new PostgresqlTranslationRepository(db)),
    });
    const registerResolver = Object.assign(
      Object.create(ProductMutationResolver.prototype) as ProductMutationResolver,
      {
        getProductUseCase: new GetProduct(products),
        getCompanyUseCase,
        registerProductCompanyUseCase: new RegisterProductCompany(products),
        mutationContracts: { registerProductCompany: 'fatal' },
      }
    );
    const searchResolver = new CompanyQueryResolver(
      new GetAllCompanies(companyReader),
      new SearchCompany(companyReader)
    );
    server = createServer({
      options: {
        resolvers: [
          AdminCompanyCorrectionsResolver,
          AdminCompanyMergesResolver,
          ProductQueryResolver,
          ProductMutationResolver,
          CompanyQueryResolver,
        ],
        container: {
          get: type => {
            if (type === ProductQueryResolver) return publicResolver;
            if (type === ProductMutationResolver) return registerResolver;
            if (type === CompanyQueryResolver) return searchResolver;
            return container.get(type);
          },
        },
        authChecker: createAuthChecker(),
      },
      config: {
        playground: false,
        plugins: [
          {
            async requestDidStart() {
              return {
                async didEncounterErrors({ errors }) {
                  for (const error of errors) {
                    if (error.path?.[0] === 'mergeAdminCompanies' && error.originalError)
                      rawMergeErrors.push(error.originalError);
                  }
                },
              };
            },
          },
        ],
      },
    });
    await server.start();
  }, 30_000);

  beforeEach(async () => {
    rawMergeErrors = [];
    await sql`delete from company_merges`;
    await sql`delete from company_corrections`;
    await sql`delete from product_tags`;
    await sql`delete from tags`;
    await sql`delete from translations`;
    await sql`delete from products`;
    await sql`delete from companies`;
    await sql`insert into companies (id, name, address, type, start_at)
      values ('company-a', '기존 회사 이름', '기존 주소', '주식회사', '1995-10-03'),
        ('company-empty', '연결 없는 회사', '', '', null)`;
    await sql`insert into products (id, slug, name, summary, description, logo_url, owned_company_id, published_at) values
      ('product-a', 'example-a', 'A', 'A 요약', '<p>A 서비스의 상세 소개</p>', '', 'company-a', '2025-01-01'),
      ('product-b', 'example-b', 'B', 'B 요약', '<p>B 서비스의 이용 안내</p>', '', 'company-a', '2025-01-01'),
      ('product-draft', 'example-draft', 'C', '미발행', null, '', 'company-a', null),
      ('product-unlinked', 'example-unlinked', 'D', '회사 미연결', null, '', null, null)`;
    input = { ...fields, expectedLinkedProductRevision: await readImpact(id) };
  });

  afterAll(async () => {
    await server?.stop();
    Container.reset(containerId);
    await sql?.end({ timeout: 5 });
  });

  async function run<T = Record<string, unknown>>(
    query: string,
    variables: Record<string, unknown> = {},
    admin = true
  ) {
    const result = await server.executeOperation<T>(
      { query, variables },
      {
        contextValue: {
          getRoles: async () => (admin ? [AuthRole.Admin] : []),
          getUserIdOrThrow: async () => 'fixture-actor',
        },
      }
    );
    if (result.body.kind !== 'single') throw new Error('Expected single result');
    return result.body.singleResult;
  }

  async function readImpact(id: string) {
    const result = await run<{ adminCompanyDetail: { linkedProductRevision: string } | null }>(detail, { id });
    const revision = result.data?.adminCompanyDetail?.linkedProductRevision;
    if (result.errors || !revision) throw new Error('Could not read company impact');
    return revision;
  }

  async function prepareMerge() {
    const sourceId = id;
    const targetId = 'company-target';
    await sql`insert into companies (id, name, address, type) values (${targetId}, '대표 회사', '대표 주소', '주식회사')`;
    await sql`insert into products (id, slug, name, summary, logo_url, owned_company_id, published_at, visibility_paused)
      values ('product-target', 'example-target', '이미 연결된 서비스', '요약', '', ${targetId}, '2025-01-01', true)`;
    const { data, errors } = await run<{ adminCompanyMergePreview: { revision: string } }>(mergePreview, {
      sourceId,
      targetId,
    });
    expect(errors).toBeUndefined();
    return { sourceId, targetId, requestId: randomUUID(), expectedRevision: data!.adminCompanyMergePreview.revision };
  }

  async function relations() {
    return sql`select id, owned_company_id, content_revision, presentation_revision from products order by id`;
  }

  async function waitForCompanyOperationLock() {
    await expect
      .poll(
        async () => {
          const [row] = await sql`select count(*)::int as waiting from pg_stat_activity
        where datname = current_database() and application_name = 'darun-company-operations' and wait_event_type = 'Lock'`;
          return row?.waiting;
        },
        { timeout: 3000 }
      )
      .toBe(1);
  }

  it.each([51, 103])('기록 %i건에서 새 정정이 추가되어도 같은 회사의 이전 기록을 모두 조회한다', async count => {
    await sql`update companies set version = ${count} where id = ${id}`;
    await sql`
      insert into company_corrections (company_id, version, previous, current, actor_id, memo, reference_url)
      select company_id, version, '{}', '{}', 'fixture-actor', company_id || ':' || version,
        'https://example.com/' || company_id || '/' || version
      from (values (${id}::text), ('company-empty')) as companies(company_id)
      cross join generate_series(1, ${count}::int) as versions(version)
    `;
    const first = await run<{ adminCompanyDetail: { corrections: { version: number }[] } }>(
      'query($id: ID!) { adminCompanyDetail(id: $id) { corrections { version } } }',
      { id }
    );
    expect(first.errors).toBeUndefined();
    const versions = first.data!.adminCompanyDetail.corrections.map(row => row.version);
    expect(versions).toEqual(Array.from({ length: 50 }, (_, index) => count - index));
    const saved = await run(mutation, { input: { ...input, expectedVersion: count } });
    expect(saved.errors).toBeUndefined();
    expect(saved.data).toMatchObject({ correctAdminCompany: { version: count + 1 } });

    for (const remaining of count === 51 ? [1] : [53, 3]) {
      const page = await run<{
        adminCompanyOlderCorrections: {
          corrections: { version: number; memo: string; referenceUrl: string }[];
          hasMore: boolean;
        };
      }>(olderCorrections, { id, beforeVersion: versions.at(-1) });
      expect(page.errors).toBeUndefined();
      const older = page.data!.adminCompanyOlderCorrections;
      expect(older.hasMore).toBe(remaining > 50);
      expect(older.corrections).toHaveLength(Math.min(50, remaining));
      for (const row of older.corrections) {
        expect(row.memo).toBe(`${id}:${row.version}`);
        expect(row.referenceUrl).toBe(`https://example.com/${id}/${row.version}`);
        versions.push(row.version);
      }
    }
    expect(versions).toEqual(Array.from({ length: count }, (_, index) => count - index));
  });

  it('이전 정정 조회는 관리자만 사용할 수 있고 잘못된 버전 경계를 거절한다', async () => {
    expect((await run(olderCorrections, { id, beforeVersion: 2 }, false)).errors?.[0]?.extensions?.['code']).toBe(
      'UNAUTHORIZED'
    );
    expect((await run(olderCorrections, { id, beforeVersion: 0 })).errors?.[0]?.extensions?.['code']).toBe(
      'BAD_USER_INPUT'
    );
    expect((await run(olderCorrections, { id, beforeVersion: 1 })).data).toMatchObject({
      adminCompanyOlderCorrections: { corrections: [], hasMore: false },
    });
  });

  it('공개 상세의 동일 회사 상품만 최근 발행순으로 최대 네 개 반환한다', async () => {
    await sql`insert into companies (id, name, address, type)
      values ('namesake', '기존 회사 이름', '', '')`;
    await sql`insert into products (id, slug, name, summary, logo_url, owned_company_id, published_at, visibility_paused)
      values ('c1', 'peer-1', 'Peer 1', '', '', ${id}, '2025-02-01', false),
        ('c2', 'peer-2', 'Peer 2', '', '', ${id}, '2025-03-01', false),
        ('c3', 'peer-3', 'Peer 3', '', '', ${id}, '2025-03-01', false),
        ('c4', 'peer-4', 'Peer 4', '', '', ${id}, '2025-04-01', false),
        ('draft', 'peer-draft', 'Draft peer', '', '', ${id}, null, false),
        ('paused', 'peer-paused', 'Paused peer', '', '', ${id}, '2025-06-01', true),
        ('unrelated', 'namesake-peer', 'Unrelated peer', '', '', 'namesake', '2025-06-01', false)`;
    await sql`update products set published_at = '2025-07-01' where id = 'product-a'`;

    const result = await run(otherCompanyProducts, { slug: 'example-a', companyId: id }, false);
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({
      productBySlug: { ownedCompany: { id, name: '기존 회사 이름' } },
      otherCompanyProducts: [{ slug: 'peer-4' }, { slug: 'peer-2' }, { slug: 'peer-3' }, { slug: 'peer-1' }],
    });

    const namesake = await run(otherCompanyProducts, { slug: 'namesake-peer', companyId: id }, false);
    expect(namesake.errors).toBeUndefined();
    expect(namesake.data).toEqual({
      productBySlug: { ownedCompany: { id: 'namesake', name: '기존 회사 이름' } },
      otherCompanyProducts: [],
    });

    for (const slug of ['peer-draft', 'peer-paused', 'unknown']) {
      const hidden = await run(otherCompanyProducts, { slug, companyId: id }, false);
      expect(hidden.errors).toBeUndefined();
      expect(hidden.data).toEqual({ productBySlug: null, otherCompanyProducts: [] });
    }
  });

  it('회사를 병합하면 현재 연결에서 공개 상품을 읽고 이전 회사 ID를 거절한다', async () => {
    const input = await prepareMerge();
    const before = await run(otherCompanyProducts, { slug: 'example-a', companyId: id }, false);
    expect(before.errors).toBeUndefined();
    expect(before.data?.['otherCompanyProducts']).toEqual([{ slug: 'example-b' }]);
    expect((await run(mergeCompanies, { input })).errors).toBeUndefined();
    const stale = await run(otherCompanyProducts, { slug: 'example-a', companyId: id }, false);
    expect(stale.errors).toBeUndefined();
    expect(stale.data).toEqual({
      productBySlug: { ownedCompany: { id: input.targetId, name: '대표 회사' } },
      otherCompanyProducts: [],
    });
    await sql`update products set visibility_paused = false where id = 'product-target'`;
    const merged = await run(otherCompanyProducts, { slug: 'example-a', companyId: input.targetId }, false);
    expect(merged.errors).toBeUndefined();
    expect(merged.data?.['otherCompanyProducts']).toEqual([{ slug: 'example-b' }, { slug: 'example-target' }]);

    await sql`update products set visibility_paused = true where id in ('product-b', 'product-target')`;
    const companyOnly = await run(otherCompanyProducts, { slug: 'example-a', companyId: input.targetId }, false);
    expect(companyOnly.errors).toBeUndefined();
    expect(companyOnly.data).toEqual({
      productBySlug: { ownedCompany: { id: input.targetId, name: '대표 회사' } },
      otherCompanyProducts: [],
    });
  });

  it('웹의 실제 영어 카드 조회에서 번역 이름과 연결된 태그를 읽는다', async () => {
    await sql`insert into tags (id, name, type) values ('peer-tag', '생산성', 'Simple')`;
    await sql`insert into product_tags (id, product_id, tag_id) values ('peer-tag-link', 'product-b', 'peer-tag')`;
    await new PostgresqlTranslationRepository(drizzle(sql)).upsert({
      entityType: 'Product',
      entityId: 'product-b',
      locale: 'en',
      field: 'name',
      value: 'English Peer',
      sourceHash: computeSourceHash('B'),
      model: 'fixture',
      promptVersion: 'fixture',
    });

    const result = await run(
      print(OtherCompanyProductsDocument),
      { slug: 'example-a', companyId: id, locale: 'en' },
      false
    );
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({
      otherCompanyProducts: [
        {
          id: 'product-b',
          slug: 'example-b',
          name: 'English Peer',
          summary: 'B 요약',
          logoUrl: '',
          tags: [{ id: 'peer-tag', name: '생산성' }],
        },
      ],
    });
  });

  it('관리자만 확인한 연결을 대표 회사로 옮기고 공개 조회와 이전 이름 검색을 갱신한다', async () => {
    const input = await prepareMerge();
    const separateReader = new PostgresqlProductRepository(drizzle(sql));
    expect((await separateReader.findOneById('product-a'))?.ownedCompanyId).toBe(id);
    expect((await run(publicProducts, {}, false)).data).toMatchObject({ a: { ownedCompany: { id } } });
    const preview = await run(mergePreview, { sourceId: input.sourceId, targetId: input.targetId });
    expect(preview.data).toMatchObject({
      adminCompanyMergePreview: {
        source: { id, name: '기존 회사 이름' },
        target: { id: input.targetId, name: '대표 회사', address: '대표 주소' },
        sourceProducts: [{ id: 'product-a' }, { id: 'product-b' }, { id: 'product-draft', publishedAt: null }],
        targetProducts: [{ id: 'product-target', visibilityPaused: true }],
      },
    });
    expect((await run(mergePreview, input, false)).errors?.[0]?.extensions?.['code']).toBe('UNAUTHORIZED');
    expect((await run(mergeCompanies, { input }, false)).errors?.[0]?.extensions?.['code']).toBe('UNAUTHORIZED');
    expect(await sql`select source_id from company_merges`).toHaveLength(0);

    const saved = await run(mergeCompanies, { input });
    expect(saved.errors).toBeUndefined();
    expect(saved.data).toMatchObject({
      mergeAdminCompanies: {
        sourceId: id,
        targetId: input.targetId,
        actorId: 'fixture-actor',
        mergedAt: expect.any(String),
        sourceFacts: { name: '기존 회사 이름', address: '기존 주소' },
        movedProducts: [{ id: 'product-a' }, { id: 'product-b' }, { id: 'product-draft', publishedAt: null }],
      },
    });
    expect((await run(mergeCompanies, { input })).data).toEqual(saved.data);
    expect(
      (await run(mergeCompanies, { input: { ...input, expectedRevision: 'a'.repeat(64) } })).errors?.[0]?.extensions?.[
        'code'
      ]
    ).toBe('COMPANY_MERGE_CONFLICT');
    expect((await run(publicProducts, {}, false)).data).toMatchObject({
      a: {
        id: 'product-a',
        description: '<p>A 서비스의 상세 소개</p>',
        ownedCompany: { id: input.targetId, name: '대표 회사', address: '대표 주소' },
      },
      b: { id: 'product-b', ownedCompany: { id: input.targetId, name: '대표 회사' } },
    });
    expect((await separateReader.findOneById('product-a'))?.ownedCompanyId).toBe(input.targetId);
    expect((await run(detail, { id })).data).toMatchObject({
      adminCompanyDetail: {
        company: { id, name: '기존 회사 이름' },
        linkedProducts: [],
      },
    });
    expect((await run(mergeReceipt, { id }, false)).errors?.[0]?.extensions?.['code']).toBe('UNAUTHORIZED');
    expect((await run(mergeReceipt, { id })).data).toMatchObject({
      adminCompanyMergeReceipt: {
        targetId: input.targetId,
        actorId: 'fixture-actor',
        movedProducts: [{ id: 'product-a' }, { id: 'product-b' }, { id: 'product-draft' }],
      },
    });
    expect((await run('{ searchCompanies(query: "기존 회사") { id name } }')).data).toEqual({
      searchCompanies: [{ id: input.targetId, name: '대표 회사' }],
    });
    await sql`insert into companies (id, name, address, type)
      select 'company-match-' || n, '기존 회사 이름 ' || n, '', '' from generate_series(1,25) n`;
    expect((await run('{ searchCompanies(query: "기존 회사 이름", first: 1) { id name } }')).data).toEqual({
      searchCompanies: [{ id: input.targetId, name: '대표 회사' }],
    });
    const staleSelection = await run(registerCompany, { slug: 'example-unlinked', companyId: id });
    expect(staleSelection.errors?.[0]).toMatchObject({ message: expect.stringContaining('대표 회사') });
    expect(
      (await run(registerCompany, { slug: 'example-unlinked', companyId: input.targetId })).errors
    ).toBeUndefined();
    expect(
      (await relations()).map(row => [row.id, row.owned_company_id, row.content_revision, row.presentation_revision])
    ).toEqual([
      ['product-a', input.targetId, '0', '1'],
      ['product-b', input.targetId, '0', '1'],
      ['product-draft', input.targetId, '0', '1'],
      ['product-target', input.targetId, '0', '0'],
      ['product-unlinked', input.targetId, '0', '1'],
    ]);
    expect(
      await sql`select 'search' from product_content_sync_intents union all select 'translation' from translation_jobs union all select 'description' from product_description_jobs`
    ).toHaveLength(0);
  });

  async function addCompanies(names: readonly string[]) {
    await sql`insert into companies (id, name, address, type)
      select left(md5(name), 26), name, '', '' from unnest(${names as string[]}::text[]) as name`;
  }

  async function searchNames(query: string) {
    const result = await run<{ searchCompanies: { name: string }[] }>(
      'query($query: String!) { searchCompanies(query: $query) { name } }',
      { query }
    );
    expect(result.errors).toBeUndefined();
    return result.data!.searchCompanies.map(company => company.name);
  }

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
    await addCompanies(['(주)비바리퍼블리카', '주식회사 카카오']);
    expect(await searchNames(query)).toEqual(['(주)비바리퍼블리카']);
  });

  it('줄바꿈하지 않는 공백으로 등록된 회사도 찾는다', async () => {
    await addCompanies(['주식회사\u00a0비바\u00a0리퍼블리카']);
    for (const query of ['㈜비바리퍼블리카', '비바 리퍼블리카', '비바\u00a0리퍼블리카']) {
      expect(await searchNames(query), query).toEqual(['주식회사\u00a0비바\u00a0리퍼블리카']);
    }
  });

  it('입력과 똑같은 이름, 법인 표기를 뺀 이름이 같은 회사, 일부만 같은 회사 순으로 보여 준다', async () => {
    await addCompanies(['네이버파이낸셜 주식회사', '(주)네이버클라우드', '네이버(주)']);
    const partial = await searchNames('네이버 주식회사');
    expect(partial[0]).toBe('네이버(주)');
    expect(partial).toHaveLength(3);
    await addCompanies(['네이버 주식회사']);
    expect((await searchNames('네이버 주식회사')).slice(0, 2)).toEqual(['네이버 주식회사', '네이버(주)']);
  });

  it('법인 표기만 입력하거나 표기를 쓰는 중이면 그 글자가 이름에 든 회사만 찾는다', async () => {
    await addCompanies(['주식회사 카카오', '네이버(주)', '구글코리아 유한회사', 'Notion Labs']);
    expect(await searchNames('주식회사')).toEqual(['주식회사 카카오']);
    expect(await searchNames('주식')).toEqual(['주식회사 카카오']);
    expect(await searchNames('(주)')).toEqual(['네이버(주)']);
    expect(await searchNames('(주')).toEqual(['네이버(주)']);
    expect(await searchNames('㈜')).toEqual([]);
  });

  it('법인 표기를 뺀 검색어의 %와 _도 글자 그대로 찾는다', async () => {
    await addCompanies(['(주)할인 100%_', '(주)할인 100점A']);
    expect(await searchNames('주식회사 100%_')).toEqual(['(주)할인 100%_']);
    expect(await searchNames('㈜%')).toEqual(['(주)할인 100%_']);
  });

  it('통합된 이전 회사 이름도 법인 표기를 무시하고 찾아 지금 회사를 먼저 보여 준다', async () => {
    await sql`update companies set name = '(주)바다소프트' where id = ${id}`;
    const merged = await run(mergeCompanies, { input: await prepareMerge() });
    expect(merged.errors).toBeUndefined();
    await addCompanies(['가나바다소프트웨어']);
    expect(await searchNames('바다소프트 주식회사')).toEqual(['대표 회사', '가나바다소프트웨어']);
  });

  it('사실이 먼저 정정되면 오래된 통합 확인을 거절한다', async () => {
    const mergeInput = await prepareMerge();
    const before = await relations();
    expect((await run(mutation, { input })).errors).toBeUndefined();
    expect((await run(mergeCompanies, { input: mergeInput })).errors?.[0]?.extensions?.['code']).toBe(
      'COMPANY_MERGE_STALE'
    );
    expect(await relations()).toEqual(before);
    expect(await sql`select source_id from company_merges`).toHaveLength(0);
  });

  it('새 연결을 먼저 잡은 트랜잭션이 끝나면 대기 중인 통합이 바뀐 범위를 거절한다', async () => {
    const mergeInput = await prepareMerge();
    let competing: ReturnType<typeof run> | undefined;
    await drizzle(sql).transaction(async tx => {
      await new PostgresqlProductRepository(tx).registerCompanyById('product-unlinked', id);
      competing = run(mergeCompanies, { input: mergeInput });
      await waitForCompanyOperationLock();
    });
    expect((await competing)?.errors?.[0]?.extensions?.['code']).toBe('COMPANY_MERGE_STALE');
    expect(await sql`select owned_company_id from products where id = 'product-unlinked'`).toEqual([
      { owned_company_id: id },
    ]);
    expect(await sql`select source_id from company_merges`).toHaveLength(0);
  });

  it('통합을 기다리던 회사 연결은 원본 ID의 연결을 거절하고 대표 회사를 안내한다', async () => {
    const input = await prepareMerge();
    let competing: ReturnType<typeof run> | undefined;
    await drizzle(sql).transaction(async tx => {
      await new PostgresqlCompanyMerges(tx).merge(input, 'fixture-actor');
      competing = run(registerCompany, { slug: 'example-unlinked', companyId: id });
      await waitForCompanyOperationLock();
    });
    expect((await competing)?.errors?.[0]).toMatchObject({ message: expect.stringContaining('대표 회사') });
    expect(await sql`select owned_company_id from products where id = 'product-unlinked'`).toEqual([
      { owned_company_id: null },
    ]);
    expect(await sql`select target_id from company_merges`).toEqual([{ target_id: input.targetId }]);
  });

  it('이력 저장 실패를 롤백하고 같은 회사를 다시 옮기거나 통합 사슬을 만들 수 없다', async () => {
    const input = await prepareMerge();
    const before = await relations();
    await sql`alter table company_merges add constraint reject_fixture_merge check (actor_id <> 'fixture-actor')`;
    try {
      expect((await run(mergeCompanies, { input })).errors?.[0]?.extensions?.['code']).toBe('INTERNAL_SERVER_ERROR');
      expect(rawMergeErrors.map(error => ({ message: error.message, cause: error.cause }))).toEqual([
        { message: 'Company merge operation failed', cause: undefined },
      ]);
    } finally {
      await sql`alter table company_merges drop constraint reject_fixture_merge`;
    }
    expect(await relations()).toEqual(before);
    expect(await sql`select source_id from company_merges`).toHaveLength(0);
    const competing = await Promise.all([run(mergeCompanies, { input }), run(mergeCompanies, { input })]);
    expect(competing[0]?.errors).toBeUndefined();
    expect(competing[1]?.data).toEqual(competing[0]?.data);
    expect(await sql`select source_id from company_merges`).toHaveLength(1);
    for (const [sourceId, targetId] of [
      [id, input.targetId],
      ['company-empty', id],
      [input.targetId, 'company-empty'],
    ]) {
      expect((await run(mergePreview, { sourceId, targetId })).errors?.[0]?.extensions?.['code']).toBe(
        'COMPANY_MERGE_CONFLICT'
      );
    }
    expect((await run(mergePreview, { sourceId: id, targetId: id })).errors?.[0]?.extensions?.['code']).toBe(
      'BAD_USER_INPUT'
    );
  });

  it('연결된 서비스가 101개로 늘어나면 미리보기와 통합을 모두 거절한다', async () => {
    const input = await prepareMerge();
    await sql`insert into products (id, slug, name, summary, logo_url, owned_company_id)
      select 'additional-' || n, 'additional-' || n, '추가 서비스', '요약', '', ${id} from generate_series(1,97) n`;
    const before = await relations();
    expect(
      (await run(mergePreview, { sourceId: id, targetId: input.targetId })).errors?.[0]?.extensions?.['code']
    ).toBe('COMPANY_MERGE_LIMIT');
    expect((await run(mergeCompanies, { input })).errors?.[0]?.extensions?.['code']).toBe('COMPANY_MERGE_LIMIT');
    expect(await relations()).toEqual(before);
    expect(await sql`select source_id from company_merges`).toHaveLength(0);
  });

  it('두 공개 서비스에서 정정한 공유 회사 정보를 읽고 ID와 소개, 설립일을 유지한다', async () => {
    const beforeDetail = await run(detail, { id });
    expect(beforeDetail.errors).toBeUndefined();
    expect(beforeDetail.data).toMatchObject({
      adminCompanyDetail: {
        version: 0,
        linkedProducts: [
          { slug: 'example-a', publishedAt: '2025-01-01T00:00:00.000Z' },
          { slug: 'example-b', publishedAt: '2025-01-01T00:00:00.000Z' },
          { slug: 'example-draft', publishedAt: null },
        ],
        corrections: [],
      },
    });
    expect((await run(detail, { id: 'company-empty' })).data).toMatchObject({
      adminCompanyDetail: { linkedProducts: [], corrections: [] },
    });
    const beforePublic = await run(publicProducts, {}, false);
    expect(beforePublic.errors).toBeUndefined();
    expect(beforePublic.data).toMatchObject({
      a: { description: '<p>A 서비스의 상세 소개</p>', ownedCompany: { id, name: '기존 회사 이름' } },
      b: { description: '<p>B 서비스의 이용 안내</p>', ownedCompany: { id, name: '기존 회사 이름' } },
    });

    const saved = await run(mutation, { input: { ...input, memo: '등기 정정' } });
    expect(saved.errors).toBeUndefined();
    expect(saved.data).toMatchObject({
      correctAdminCompany: { version: 1, company: { id, startAt: '1995-10-03T00:00:00.000Z' } },
    });
    const publicResult = await run(publicProducts, {}, false);
    expect(publicResult.errors).toBeUndefined();
    expect(publicResult.data).toEqual({
      a: {
        id: 'product-a',
        summary: 'A 요약',
        description: '<p>A 서비스의 상세 소개</p>',
        ownedCompany: { id, name: '새 회사 이름', address: '기존 주소', startAt: '1995-10-03T00:00:00.000Z' },
      },
      b: {
        id: 'product-b',
        summary: 'B 요약',
        description: '<p>B 서비스의 이용 안내</p>',
        ownedCompany: { id, name: '새 회사 이름', address: '기존 주소', startAt: '1995-10-03T00:00:00.000Z' },
      },
    });
    expect((await run(detail, { id })).data).toMatchObject({
      adminCompanyDetail: {
        corrections: [
          {
            version: 1,
            actorId: 'fixture-actor',
            previous: { name: '기존 회사 이름' },
            current: { name: '새 회사 이름' },
            memo: '등기 정정',
            correctedAt: expect.any(String),
          },
        ],
      },
    });
  });

  it('같은 버전의 두 정정 중 하나만 기록하고 그 버전을 사용해 날짜를 비울 수 있다', async () => {
    const competing = await Promise.all([
      run(mutation, { input }),
      run(mutation, { input: { ...input, name: '다른 정정' } }),
    ]);
    expect(competing.filter(result => !result.errors)).toHaveLength(1);
    expect(competing.find(result => result.errors)?.errors?.[0]?.extensions?.['code']).toBe('COMPANY_CORRECTION_STALE');
    expect(await sql`select version from company_corrections`).toEqual([{ version: 1 }]);
    const cleared = await run(mutation, { input: { ...input, expectedVersion: 1, startAt: null } });
    expect(cleared.errors).toBeUndefined();
    expect(cleared.data).toMatchObject({ correctAdminCompany: { version: 2, company: { startAt: null } } });
  });

  it('기존의 빈 회사 정보를 그대로 두고 이름과 근거 링크를 정정할 수 있다', async () => {
    const emptyId = 'company-empty';
    const saved = await run(mutation, {
      input: {
        ...input,
        id: emptyId,
        address: '',
        type: '',
        referenceUrl: 'https:records.example',
        expectedLinkedProductRevision: await readImpact(emptyId),
      },
    });
    expect(saved.errors).toBeUndefined();
    expect(await sql`select name, address, type from companies where id = ${emptyId}`).toEqual([
      { name: '새 회사 이름', address: '', type: '' },
    ]);
    expect((await run(detail, { id: emptyId })).data).toMatchObject({
      adminCompanyDetail: { corrections: [{ referenceUrl: 'https://records.example/' }] },
    });
  });

  it('확인 뒤 서비스가 발행되면 회사 정정을 보류하고 새 영향 확인 뒤 저장한다', async () => {
    await sql`update products set published_at = '2025-02-01' where id = 'product-draft'`;
    const stale = await run(mutation, { input });
    expect(stale.errors?.[0]?.extensions?.['code']).toBe('COMPANY_CORRECTION_IMPACT_CHANGED');
    expect(await sql`select name, version from companies where id = ${id}`).toEqual([
      { name: '기존 회사 이름', version: 0 },
    ]);
    expect(await sql`select version from company_corrections`).toEqual([]);
    const saved = await run(mutation, { input: { ...input, expectedLinkedProductRevision: await readImpact(id) } });
    expect(saved.errors).toBeUndefined();
    expect(saved.data).toMatchObject({ correctAdminCompany: { version: 1 } });
  });

  it.each([
    { transition: '공개 중지', paused: true },
    { transition: '재공개', paused: false },
  ])('영향 확인 뒤 $transition 하면 현재 공개 상태를 확인할 때까지 정정을 거절한다', async ({ paused }) => {
    await sql`update products set visibility_paused = ${!paused} where id = 'product-a'`;
    const reviewed = await readImpact(id);
    await sql`update products set visibility_paused = ${paused} where id = 'product-a'`;

    const stale = await run(mutation, { input: { ...input, expectedLinkedProductRevision: reviewed } });
    expect(stale.errors?.[0]?.extensions?.['code']).toBe('COMPANY_CORRECTION_IMPACT_CHANGED');
    expect(await sql`select name, version from companies where id = ${id}`).toEqual([
      { name: '기존 회사 이름', version: 0 },
    ]);
    expect(await sql`select version from company_corrections`).toEqual([]);

    const currentDetail = await run(detail, { id });
    expect(currentDetail.errors).toBeUndefined();
    expect(currentDetail.data).toMatchObject({
      adminCompanyDetail: {
        linkedProducts: [
          { slug: 'example-a', publishedAt: '2025-01-01T00:00:00.000Z', visibilityPaused: paused },
          { slug: 'example-b', publishedAt: '2025-01-01T00:00:00.000Z', visibilityPaused: false },
          { slug: 'example-draft', publishedAt: null, visibilityPaused: false },
        ],
      },
    });
    const checkedAgain = await readImpact(id);
    expect(checkedAgain).not.toBe(reviewed);
    const saved = await run(mutation, {
      input: { ...input, expectedLinkedProductRevision: checkedAgain, confirmedLinkedProductVisibility: true },
    });
    expect(saved.errors).toBeUndefined();
    expect(saved.data).toMatchObject({ correctAdminCompany: { version: 1 } });
    expect(await sql`select version from company_corrections`).toEqual([{ version: 1 }]);
  });

  it('공개 중지 상태가 있는 회사는 구형 화면에서 최신 영향으로 제출해도 상태를 확인할 때까지 거절한다', async () => {
    await sql`update products set visibility_paused = true where id = 'product-a'`;
    const legacyDetail = await run<{ adminCompanyDetail: { linkedProductRevision: string } }>(
      detail.replace(' visibilityPaused', ''),
      { id }
    );
    expect(legacyDetail.errors).toBeUndefined();

    const unconfirmed = await run(mutation, {
      input: { ...input, expectedLinkedProductRevision: legacyDetail.data!.adminCompanyDetail.linkedProductRevision },
    });
    expect(unconfirmed.errors?.[0]?.extensions?.['code']).toBe('COMPANY_CORRECTION_VISIBILITY_REVIEW_REQUIRED');
    expect(await sql`select name, version from companies where id = ${id}`).toEqual([
      { name: '기존 회사 이름', version: 0 },
    ]);
    expect(await sql`select version from company_corrections`).toEqual([]);
  });

  it('회사를 정정하는 동안 새 연결·발행·공개 중지를 대기시키고 영향이 없는 변경은 허용한다', async () => {
    await sql.begin(async correction => {
      await correction`select id from companies where id = ${id} for update`;
      await expect(
        sql.begin(async writer => {
          await writer`set local lock_timeout = '250ms'`;
          await writer`update products set owned_company_id = ${id} where id = 'product-unlinked'`;
        })
      ).rejects.toMatchObject({ code: '55P03' });
      await expect(
        sql.begin(async writer => {
          await writer`set local lock_timeout = '250ms'`;
          await writer`update products set published_at = '2025-02-01' where id = 'product-draft'`;
        })
      ).rejects.toMatchObject({ code: '55P03' });
      await expect(
        sql.begin(async writer => {
          await writer`set local lock_timeout = '250ms'`;
          await writer`update products set visibility_paused = true where id = 'product-a'`;
        })
      ).rejects.toMatchObject({ code: '55P03' });
      await sql.begin(async writer => {
        await writer`set local lock_timeout = '250ms'`;
        await writer`update products set visibility_paused = false, summary = '새 소개' where id = 'product-a'`;
      });
      expect(await correction`select owned_company_id from products where id = 'product-unlinked'`).toEqual([
        { owned_company_id: null },
      ]);
    });
    await sql`update products set owned_company_id = ${id} where id = 'product-unlinked'`;
    expect(await readImpact(id)).not.toBe(input.expectedLinkedProductRevision);
  });

  it('관리자만 상세를 읽거나 정정하며 이력 저장 실패 때 회사 변경도 되돌린다', async () => {
    expect((await run(detail, { id }, false)).errors?.[0]?.extensions?.['code']).toBe('UNAUTHORIZED');
    expect((await run(mutation, { input }, false)).errors?.[0]?.extensions?.['code']).toBe('UNAUTHORIZED');
    expect(
      (await run(mutation, { input: { ...input, name: 'x'.repeat(101) } })).errors?.[0]?.extensions?.['code']
    ).toBe('BAD_USER_INPUT');
    await sql`alter table company_corrections add constraint test_reject_history check (memo <> 'reject-history')`;
    try {
      const failure = await run(mutation, { input: { ...input, memo: 'reject-history' } });
      expect(failure.errors?.[0]?.extensions?.['code']).toBe('INTERNAL_SERVER_ERROR');
      expect(failure.errors?.[0]?.message).not.toContain('reject-history');
      expect(await sql`select name, version from companies where id = ${id}`).toEqual([
        { name: '기존 회사 이름', version: 0 },
      ]);
      expect(await sql`select version from company_corrections`).toEqual([]);
    } finally {
      await sql`alter table company_corrections drop constraint test_reject_history`;
    }
  });
});
