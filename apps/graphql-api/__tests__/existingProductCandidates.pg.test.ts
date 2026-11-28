import 'reflect-metadata';
import { PostgresqlProductRepository } from '@darun/products-datasource';
import { CreateProduct } from '@darun/products-domain';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';
import { PostgresqlExistingProductCandidates } from '../src/adapters/PostgresqlExistingProductCandidates';
import { ExistingProductCandidatesResolver } from '../src/app/graphql/ExistingProductCandidates.resolver';

const url = process.env['PRODUCT_CANDIDATES_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;

const candidateQuery = `
  query($name: String, $officialUrl: String) {
    existingProductCandidates(name: $name, officialUrl: $officialUrl) {
      items { name slug published companyName matchesName matchesUrl links { title url } }
      hasMore
    }
  }
`;

suite('existing product candidates with Apollo and PostgreSQL', () => {
  let db: ReturnType<typeof postgres>;
  let server: ReturnType<typeof createServer>;
  let createProduct: CreateProduct;

  beforeAll(async () => {
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_product_candidates') {
      throw new Error('Requires isolated local darun_product_candidates database');
    }
    db = postgres(url!, { connect_timeout: 5 });
    const drizzleDb = drizzle(db);
    await migrate(drizzleDb, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    createProduct = new CreateProduct(new PostgresqlProductRepository(drizzleDb));
    const resolver = new ExistingProductCandidatesResolver(new PostgresqlExistingProductCandidates(drizzleDb));
    server = createServer({
      options: {
        resolvers: [ExistingProductCandidatesResolver],
        container: { get: () => resolver },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 30_000);

  afterAll(async () => {
    await server?.stop();
    await db?.end({ timeout: 5 });
  });

  async function query(variables: { name?: string; officialUrl?: string }, isAdmin = true) {
    const response = await server.executeOperation(
      { query: candidateQuery, variables },
      { contextValue: { getRoles: async () => (isAdmin ? [AuthRole.Admin] : []) } }
    );
    if (response.body.kind !== 'single') throw new Error('Expected a single GraphQL result');
    return response.body.singleResult;
  }

  it('keeps exact name and URL reasons independent, including a draft and a legacy link', async () => {
    await db`insert into companies (id, name, address, type)
      values ('fixture-co', 'North Labs', 'Fixture Address', 'company')`;
    await db`insert into products (id, slug, name, summary, logo_url, owned_company_id, published_at)
      values ('candidate-a', 'north-legacy', 'North Desk', '', '', 'fixture-co', now()),
        ('candidate-b', 'north-new', 'North Desk', '', '', null, null),
        ('candidate-c', 'north-routes', 'North Routes', '', '', null, null),
        ('candidate-d', 'north-other', 'North Other', '', '', null, null)`;
    await db`insert into product_links (id, product_id, title, icon_url, link, display_link)
      values ('url-a', 'candidate-a', 'Official', '', 'HTTPS://North.example:443/Desk?plan=team#intro', 'north.example'),
        ('url-b', 'candidate-b', 'Other', '', 'https://north.example/Desk?plan=solo', 'north.example'),
        ('url-c', 'candidate-c', 'Other product', '', 'https://north.example/Routes?plan=team', 'north.example'),
        ('url-d', 'candidate-d', 'Case difference', '', 'https://north.example/desk?plan=team', 'north.example')`;
    const result = await query({ name: '  north desk ', officialUrl: 'https://north.example/Desk?plan=team#team' });
    expect(result.errors).toBeUndefined();
    expect(result.data?.existingProductCandidates).toEqual({
      items: [
        {
          name: 'North Desk',
          slug: 'north-legacy',
          published: true,
          companyName: 'North Labs',
          matchesName: true,
          matchesUrl: true,
          links: [{ title: 'Official', url: 'HTTPS://North.example:443/Desk?plan=team#intro' }],
        },
        {
          name: 'North Desk',
          slug: 'north-new',
          published: false,
          companyName: null,
          matchesName: true,
          matchesUrl: false,
          links: [{ title: 'Other', url: 'https://north.example/Desk?plan=solo' }],
        },
      ],
      hasMore: false,
    });

    const urlOnly = await query({ officialUrl: 'https://north.example/Desk?plan=team' });
    expect(urlOnly.data?.existingProductCandidates).toMatchObject({
      items: [{ slug: 'north-legacy', matchesName: false, matchesUrl: true }],
    });
  });

  it('returns the same bounded result in stable order, and rejects unauthorized lookups', async () => {
    await db`insert into products (id, slug, name, summary, logo_url)
      select 'echo-' || i, 'echo-' || i, 'Echo', '', '' from generate_series(10, 21) i`;
    const result = await query({ name: 'Echo' });
    expect(result.errors).toBeUndefined();
    expect(result.data?.existingProductCandidates).toMatchObject({
      items: Array.from({ length: 10 }, (_, index) => ({ slug: `echo-${21 - index}` })),
      hasMore: true,
    });
    const denied = await query({ name: 'Echo' }, false);
    expect(denied.errors).toHaveLength(1);
    expect(denied.data).toBeNull();
  });

  it('matches the same internationalized URL across manual and research storage forms', async () => {
    const manualUrl = 'https://예시.example/제품/%ea%b0%80?plan=팀';
    const researchUrl = new URL('https://예시.example/제품/가?plan=팀').href;
    await createProduct.execute({
      name: 'Manual entry',
      slug: 'manual-entry',
      summary: 'Fixture',
      logoUrl: 'https://assets.example/manual.png',
      officialUrl: manualUrl,
    });
    await db`insert into products (id, slug, name, summary, logo_url)
      values ('encoded-legacy', 'encoded-legacy', 'Prior research', '', '')`;
    await db`insert into product_links (id, product_id, title, icon_url, link, display_link)
      values ('url-encoded', 'encoded-legacy', 'Registered site', '', ${researchUrl}, '예시.example')`;

    for (const officialUrl of [manualUrl, researchUrl]) {
      const result = await query({ name: 'Unrelated title', officialUrl });
      expect(result.errors).toBeUndefined();
      expect(result.data?.existingProductCandidates).toMatchObject({
        items: [
          { slug: 'encoded-legacy', matchesName: false, matchesUrl: true },
          { slug: 'manual-entry', matchesName: false, matchesUrl: true },
        ],
        hasMore: false,
      });
    }
    for (const officialUrl of ['https://예시.example/제품%2F가?plan=팀', 'https://예시.example/제품/가?plan=개인']) {
      const result = await query({ officialUrl });
      expect(result.errors).toBeUndefined();
      expect(result.data?.existingProductCandidates).toEqual({ items: [], hasMore: false });
    }
  });

  it('passes earlier nonmatching links to find a browser-equivalent address after ignoring a long fragment', async () => {
    const officialUrl =
      "https://known.example/products/{app}?author=O'Reilly&title=프로젝트자동화업무흐름관리및팀협업서비스설정가이드";
    await createProduct.execute({
      name: 'Stored URL',
      slug: 'stored-url',
      summary: 'Fixture',
      logoUrl: 'https://assets.example/catalog.png',
      officialUrl,
    });
    await db`insert into products (id, slug, name, summary, logo_url)
      values ('same-host-first', 'same-host-first', 'Entered name', '', '')`;
    await db`insert into product_links (id, product_id, title, icon_url, link, display_link)
      select 'other-' || i, 'same-host-first', 'Other URL', '', 'https://known.example/other-' || i, 'known.example'
      from generate_series(1000, 1140) i`;

    const lookupUrl = `${new URL(officialUrl).href}#:~:text=${'selection'.repeat(40)}`;
    const result = await query({ name: 'Entered name', officialUrl: lookupUrl });
    expect(result.errors).toBeUndefined();
    expect(result.data?.existingProductCandidates).toMatchObject({
      items: [
        { slug: 'stored-url', matchesUrl: true, matchesName: false },
        { slug: 'same-host-first', matchesUrl: false, matchesName: true },
      ],
      hasMore: false,
    });
  });

  it('reports a lookup that exceeds its budget as a failure and allows the next lookup', async () => {
    const input = { officialUrl: 'https://deadline.example/service' };
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => {
      now += 9_000;
      return now;
    });
    try {
      const result = await query(input);
      expect(result.errors).toHaveLength(1);
      expect(result.data).toBeNull();
    } finally {
      clock.mockRestore();
    }
    const retried = await query(input);
    expect(retried.errors).toBeUndefined();
    expect(retried.data?.existingProductCandidates).toEqual({ items: [], hasMore: false });
  });

  it('matches a newly saved official site and rolls the product back when saving its link fails', async () => {
    await createProduct.execute({
      name: 'Delta Desk',
      slug: 'delta-desk',
      summary: 'A distinct catalog service',
      logoUrl: 'https://assets.example/delta.png',
      officialUrl: 'https://delta.example',
    });
    const result = await query({ officialUrl: 'https://DELTA.example:443/#overview' });
    expect(result.errors).toBeUndefined();
    expect(result.data?.existingProductCandidates).toMatchObject({
      items: [{ slug: 'delta-desk', matchesUrl: true, links: [{ url: 'https://delta.example' }] }],
    });
    expect(await db`select role from product_links where link = 'https://delta.example'`).toEqual([
      { role: 'official' },
    ]);

    try {
      await db`alter table product_links add constraint fixture_reject_link
        check (link <> 'https://rollback.example')`;
      await expect(
        createProduct.execute({
          name: 'Rolled back',
          slug: 'rolled-back',
          summary: 'Fixture',
          logoUrl: 'https://assets.example/rollback.png',
          officialUrl: 'https://rollback.example',
        })
      ).rejects.toMatchObject({ cause: { code: '23514' } });
      expect(await db`select slug from products where slug = 'rolled-back'`).toEqual([]);
    } finally {
      await db`alter table product_links drop constraint if exists fixture_reject_link`;
    }
  });
});
