import 'reflect-metadata';
import { PostgresqlCompanionProducts } from '@darun/products-datasource';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { CompanionProductsResolver } from '../src/app/graphql/CompanionProducts.resolver';

const url = process.env['COMPANION_PRODUCTS_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;
const add = `mutation($input: AddCompanionProductInput!) { addCompanionProduct(input: $input) }`;
const remove = `mutation($productId: ID!, $companionProductId: ID!) { removeCompanionProduct(productId: $productId, companionProductId: $companionProductId) }`;
const admin = `query($slug: String!) { adminCompanionProducts(slug: $slug) { productId items { productId name slug context integrationDetails isPublished } } }`;
const publicRead = `query($slug: String!) { companionProducts(slug: $slug) { productId context integrationDetails isPublished } }`;
const input = { productId: 'source', companionProductId: 'target', context: '함께 사용' };

suite('Companion products through GraphQL and PostgreSQL', () => {
  let sql: ReturnType<typeof postgres>;
  let server: ReturnType<typeof createServer>;
  beforeAll(async () => {
    const target = new URL(url!);
    if (
      !['localhost', '127.0.0.1'].includes(target.hostname) ||
      target.pathname !== '/darun_companion_products' ||
      target.search ||
      target.hash
    )
      throw new Error('Requires isolated local darun_companion_products database');
    sql = postgres(url!, { connect_timeout: 5, max: 5 });
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    const resolver = new CompanionProductsResolver(new PostgresqlCompanionProducts(db));
    server = createServer({
      options: {
        resolvers: [CompanionProductsResolver],
        container: { get: () => resolver },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 30000);
  beforeEach(async () => {
    await sql`delete from companion_products`;
    await sql`delete from products`;
    await sql`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused) values
      ('source', 'source', 'Source', '', '', now(), false),
      ('target', 'target', 'Target', '', '', now(), false),
      ('draft', 'draft', 'Draft', '', '', null, false),
      ('paused', 'paused', 'Paused', '', '', now(), true)`;
  });
  afterAll(async () => {
    await server?.stop();
    await sql?.end({ timeout: 5 });
  });
  async function run(query: string, variables: Record<string, unknown>, isAdmin = false) {
    const result = await server.executeOperation(
      { query, variables },
      { contextValue: { getRoles: async () => (isAdmin ? [AuthRole.Admin] : []) } }
    );
    if (result.body.kind !== 'single') throw new Error('Expected single result');
    return result.body.singleResult;
  }
  it('enforces authorization, conflicts, input validation and durable constraints', async () => {
    for (const [query, variables] of [
      [admin, { slug: 'source' }],
      [add, { input }],
      [remove, input],
    ] as const)
      expect((await run(query, variables)).errors).toHaveLength(1);
    expect(await run(add, { input }, true)).toMatchObject({ data: { addCompanionProduct: true } });
    expect((await run(add, { input }, true)).errors?.[0].extensions?.code).toBe('CONFLICT');
    expect(
      (await run(add, { input: { ...input, companionProductId: 'source' } }, true)).errors?.[0].extensions?.code
    ).toBe('BAD_USER_INPUT');
    expect((await run(add, { input: { ...input, context: '   ' } }, true)).errors?.[0].extensions?.code).toBe(
      'BAD_USER_INPUT'
    );
    expect(
      (await run(add, { input: { ...input, companionProductId: 'missing' } }, true)).errors?.[0].extensions?.code
    ).toBe('BAD_USER_INPUT');
    expect(
      (await run(add, { input: { ...input, companionProductId: 'draft', context: 'x\ny' } }, true)).errors?.[0]
        .extensions?.code
    ).toBe('BAD_USER_INPUT');
    expect(
      (await run(add, { input: { ...input, integrationDetails: 'x'.repeat(5001) } }, true)).errors?.[0].extensions?.code
    ).toBe('BAD_USER_INPUT');
    expect(
      (await run(add, { input: { ...input, companionProductId: 'target\0' } }, true)).errors?.[0].extensions?.code
    ).toBe('BAD_USER_INPUT');
    expect((await run(add, { input: { ...input, context: 'x\0y' } }, true)).errors?.[0].extensions?.code).toBe(
      'BAD_USER_INPUT'
    );
    expect(
      (await run(add, { input: { ...input, integrationDetails: 'x\0y' } }, true)).errors?.[0].extensions?.code
    ).toBe('BAD_USER_INPUT');
    expect((await run(publicRead, { slug: 'source\0' })).errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    await expect(
      sql`insert into companion_products (product_id, companion_product_id, context) values ('source', 'source', 'x')`
    ).rejects.toThrow();
    await expect(
      sql`insert into companion_products (product_id, companion_product_id, context) values ('source', 'missing', 'x')`
    ).rejects.toThrow();
    await expect(
      sql`insert into companion_products (product_id, companion_product_id, context) values ('source', 'target', 'x')`
    ).rejects.toThrow();
  });
  it('counts an emoji as one character, as the database does', async () => {
    const longest = { context: `🙂${'맥'.repeat(254)}`, integrationDetails: `🙂${'연'.repeat(4999)}` };
    expect(
      (await run(add, { input: { ...input, context: `${longest.context}락` } }, true)).errors?.[0].extensions?.code
    ).toBe('BAD_USER_INPUT');
    expect(await run(add, { input: { ...input, ...longest } }, true)).toMatchObject({
      data: { addCompanionProduct: true },
    });
    expect(await run(publicRead, { slug: 'source' })).toMatchObject({ data: { companionProducts: [longest] } });
  });
  it('filters both endpoints, preserves direction and lets admins remove stale links', async () => {
    for (const id of ['target', 'draft', 'paused'])
      expect((await run(add, { input: { ...input, companionProductId: id } }, true)).errors).toBeUndefined();
    expect(await run(publicRead, { slug: 'source' })).toMatchObject({
      data: { companionProducts: [{ productId: 'target', context: '함께 사용', integrationDetails: null }] },
    });
    expect(await run(publicRead, { slug: 'target' })).toMatchObject({ data: { companionProducts: [] } });
    expect(
      await run(
        add,
        {
          input: {
            productId: 'target',
            companionProductId: 'source',
            context: '반대 방향',
            integrationDetails: '연동 설명',
          },
        },
        true
      )
    ).toMatchObject({ data: { addCompanionProduct: true } });
    expect(await run(publicRead, { slug: 'target' })).toMatchObject({
      data: { companionProducts: [{ productId: 'source', context: '반대 방향', integrationDetails: '연동 설명' }] },
    });
    expect(await run(admin, { slug: 'source' }, true)).toMatchObject({
      data: {
        adminCompanionProducts: {
          productId: 'source',
          items: [
            { productId: 'draft', isPublished: false },
            { productId: 'paused', isPublished: false },
            { productId: 'target', isPublished: true },
          ],
        },
      },
    });
    await sql`update products set visibility_paused = true where id = 'target'`;
    expect(await run(publicRead, { slug: 'source' })).toMatchObject({ data: { companionProducts: [] } });
    expect(await run(remove, input, true)).toMatchObject({ data: { removeCompanionProduct: true } });
    await sql`update products set visibility_paused = false where id = 'target'`;
    expect(await run(publicRead, { slug: 'source' })).toMatchObject({ data: { companionProducts: [] } });
    expect(await run(publicRead, { slug: 'target' })).toMatchObject({
      data: { companionProducts: [{ productId: 'source', context: '반대 방향', integrationDetails: '연동 설명' }] },
    });
    await sql`update products set visibility_paused = true where id = 'source'`;
    await sql`update products set published_at = now() where id = 'draft'`;
    expect(await run(publicRead, { slug: 'source' })).toMatchObject({ data: { companionProducts: [] } });
    await sql`update products set visibility_paused = false, published_at = null where id = 'source'`;
    expect(await run(publicRead, { slug: 'source' })).toMatchObject({ data: { companionProducts: [] } });
    expect(await run(admin, { slug: 'missing' }, true)).toMatchObject({ data: { adminCompanionProducts: null } });
  });
});
