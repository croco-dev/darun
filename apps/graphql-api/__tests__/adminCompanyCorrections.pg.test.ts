import 'reflect-metadata';
import { PostgresqlCompanyRepository } from '@darun/companies-datasource';
import { GetCompany } from '@darun/companies-domain';
import { PostgresqlProductRepository } from '@darun/products-datasource';
import { GetPublishedProduct } from '@darun/products-domain';
import { ProductQueryResolver } from '@darun/products-feature/server';
import { DrizzleToken } from '@darun/provider-database';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { Container } from 'typedi';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { AdminCompanyCorrectionsResolver } from '../src/app/graphql/AdminCompanyCorrections.resolver';

const url = process.env['COMPANY_CORRECTION_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;
const detail = `
  query($id: ID!) {
    adminCompanyDetail(id: $id) {
      company { id name address startAt }
      version
      linkedProductRevision
      linkedProducts { slug publishedAt }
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
const publicProducts = `
  query {
    a: productBySlug(slug: "example-a") { id summary description ownedCompany { id name address startAt } }
    b: productBySlug(slug: "example-b") { id summary description ownedCompany { id name address startAt } }
  }
`;

suite('회사 정정의 GraphQL 및 PostgreSQL 계약', () => {
  let sql: ReturnType<typeof postgres>;
  let server: ReturnType<typeof createServer>;
  const id = 'company-a';
  const containerId = 'company-corrections-postgres-fixture';
  const fields = { id, expectedVersion: 0, name: '새 회사 이름', type: '주식회사', address: '기존 주소' };
  let input: typeof fields & { expectedLinkedProductRevision: string };

  beforeAll(async () => {
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_company_corrections') {
      throw new Error('Requires isolated local darun_company_corrections database');
    }
    sql = postgres(url!, { connect_timeout: 5 });
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    const products = new PostgresqlProductRepository(db);
    const container = Container.of(containerId);
    container.set(DrizzleToken, db);
    const corrections = container.get(AdminCompanyCorrectionsResolver);
    const publicResolver = Object.assign(Object.create(ProductQueryResolver.prototype) as ProductQueryResolver, {
      getPublishedProductUseCase: new GetPublishedProduct(products),
      getCompanyUseCase: new GetCompany(new PostgresqlCompanyRepository(db)),
    });
    server = createServer({
      options: {
        resolvers: [AdminCompanyCorrectionsResolver, ProductQueryResolver],
        container: { get: type => (type === AdminCompanyCorrectionsResolver ? corrections : publicResolver) },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 30_000);

  beforeEach(async () => {
    await sql`delete from company_corrections`;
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

  it('회사를 정정하는 동안 새 연결과 발행을 대기시키고 관련 없는 상품 변경은 허용한다', async () => {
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
      await sql.begin(async writer => {
        await writer`set local lock_timeout = '250ms'`;
        await writer`update products set summary = '새 소개' where id = 'product-a'`;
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
