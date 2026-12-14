import 'reflect-metadata';
import type { ApolloServer } from '@apollo/server';
import { PostgresqlProductFileFormats } from '@darun/products-datasource';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { ProductFileFormatsResolver } from '../src/app/graphql/ProductFileFormats.resolver';

const url = process.env['PRODUCT_FILE_FORMATS_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;
const discover = `query ($extension: String!, $action: FileFormatAction!, $after: ID) {
  productsByFileFormat(extension: $extension, action: $action, after: $after) {
    formatKnown products { id slug name sourceUrl } nextAfter
  }
}`;
const save = `mutation ($input: SaveAdminProductFileFormatInput!) {
  saveAdminProductFileFormat(input: $input) { extension action sourceUrl }
}`;
const remove = `mutation ($productId: ID!, $extension: String!, $action: FileFormatAction!) {
  removeAdminProductFileFormat(productId: $productId, extension: $extension, action: $action)
}`;
const list = `query ($slug: String!) {
  adminProductFileFormats(slug: $slug) { productId items { extension action sourceUrl } }
}`;

suite('파일 형식의 GraphQL 및 PostgreSQL 계약', () => {
  let sql: postgres.Sql;
  let server: ApolloServer;

  beforeAll(async () => {
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_product_file_formats') {
      throw new Error('Requires isolated local darun_product_file_formats database');
    }
    sql = postgres(url!, { connect_timeout: 5 });
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    const resolver = new ProductFileFormatsResolver(new PostgresqlProductFileFormats(db));
    server = createServer({
      options: {
        resolvers: [ProductFileFormatsResolver],
        container: { get: () => resolver },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 30_000);

  beforeEach(async () => {
    await sql`delete from products`;
    await sql`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused)
      values ('viewer', 'viewer', 'Viewer', '', '', now(), false),
             ('editor', 'editor', 'Editor', '', '', now(), false),
             ('hidden', 'hidden', 'Hidden', '', '', now(), true),
             ('draft', 'draft', 'Draft', '', '', null, false)`;
  });
  afterAll(async () => {
    await server?.stop();
    await sql?.end({ timeout: 5 });
  });

  async function run(query: string, variables: Record<string, unknown>, admin = false) {
    const response = await server.executeOperation(
      { query, variables },
      {
        contextValue: { getRoles: async () => (admin ? [AuthRole.Admin] : []), getUserIdOrThrow: async () => 'editor' },
      }
    );
    if (response.body.kind !== 'single') throw new Error('Expected single GraphQL result');
    return response.body.singleResult;
  }
  const put = (productId: string, extension: string, action: string, sourceUrl: string, admin = true) =>
    run(save, { input: { productId, extension, action, sourceUrl } }, admin);
  const find = (extension: string, action: string, after?: string) => run(discover, { extension, action, after });

  it('공개 상품의 확인된 동작만 반환하고 대소문자와 선행 점을 정규화한다', async () => {
    await put('viewer', '.SVG', 'VIEW', 'https://example.com/view');
    await put('editor', 'svg', 'EDIT', 'https://example.com/edit');
    await put('editor', 'svg', 'EXPORT', 'https://example.com/export');
    await put('hidden', 'svg', 'EDIT', 'https://example.com/hidden');
    await put('draft', 'svg', 'EDIT', 'https://example.com/draft');
    expect((await find(' SVG ', 'VIEW')).data).toEqual({
      productsByFileFormat: {
        formatKnown: true,
        products: [{ id: 'viewer', slug: 'viewer', name: 'Viewer', sourceUrl: 'https://example.com/view' }],
        nextAfter: null,
      },
    });
    expect((await find('.sVg', 'EDIT')).data).toEqual({
      productsByFileFormat: {
        formatKnown: true,
        products: [{ id: 'editor', slug: 'editor', name: 'Editor', sourceUrl: 'https://example.com/edit' }],
        nextAfter: null,
      },
    });
    expect((await find('svg', 'EXPORT')).data).toEqual({
      productsByFileFormat: {
        formatKnown: true,
        products: [{ id: 'editor', slug: 'editor', name: 'Editor', sourceUrl: 'https://example.com/export' }],
        nextAfter: null,
      },
    });
    expect((await find('pdf', 'EDIT')).data).toEqual({
      productsByFileFormat: { formatKnown: false, products: [], nextAfter: null },
    });
    await put('viewer', 'pdf', 'VIEW', 'https://example.com/pdf');
    expect((await find('pdf', 'EDIT')).data).toEqual({
      productsByFileFormat: { formatKnown: true, products: [], nextAfter: null },
    });
    await sql`update products set visibility_paused = true where id = 'viewer'`;
    expect((await find('pdf', 'VIEW')).data).toEqual({
      productsByFileFormat: { formatKnown: false, products: [], nextAfter: null },
    });
  });

  it('같은 동작의 출처 정정과 삭제를 다른 동작과 분리하고 공개 결과에 즉시 반영한다', async () => {
    await put('editor', 'pdf', 'VIEW', 'https://example.com/view');
    await put('editor', '.PDF', 'EDIT', 'https://example.com/old');
    const corrected = await put('editor', 'pdf', 'EDIT', 'https://example.com/new');
    expect(corrected.errors).toBeUndefined();
    expect((await run(list, { slug: 'editor' }, true)).data).toEqual({
      adminProductFileFormats: {
        productId: 'editor',
        items: [
          { extension: 'pdf', action: 'EDIT', sourceUrl: 'https://example.com/new' },
          { extension: 'pdf', action: 'VIEW', sourceUrl: 'https://example.com/view' },
        ],
      },
    });
    expect((await run(remove, { productId: 'editor', extension: '.PDF', action: 'EDIT' }, true)).data).toEqual({
      removeAdminProductFileFormat: true,
    });
    expect((await find('pdf', 'EDIT')).data).toEqual({
      productsByFileFormat: { formatKnown: true, products: [], nextAfter: null },
    });
    expect((await find('pdf', 'VIEW')).data).toMatchObject({ productsByFileFormat: { products: [{ id: 'editor' }] } });
    await sql`delete from products where id = 'editor'`;
    expect(await sql`select product_id from product_file_formats where product_id = 'editor'`).toHaveLength(0);
  });

  it('관리자 권한과 안전하지 않은 출처 및 잘못된 입력을 서버에서 거절한다', async () => {
    expect((await put('editor', 'pdf', 'VIEW', 'https://example.com/docs', false)).errors).toHaveLength(1);
    expect((await run(list, { slug: 'editor' })).errors).toHaveLength(1);
    expect((await run(remove, { productId: 'editor', extension: 'pdf', action: 'VIEW' })).errors).toHaveLength(1);
    for (const source of ['javascript:alert(1)', 'http://127.0.0.1/private', 'https://user:pass@example.com/a']) {
      expect((await put('editor', 'pdf', 'VIEW', source)).errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    }
    for (const extension of ['..pdf', 'p/df', 'K', 'a'.repeat(17)]) {
      expect((await find(extension, 'EDIT')).errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    }
    expect((await put('missing', 'pdf', 'EDIT', 'https://example.com/docs')).errors?.[0].extensions?.code).toBe(
      'BAD_USER_INPUT'
    );
    expect((await find('pdf', 'EDIT', '\0')).errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    expect((await find('pdf', 'UNKNOWN')).errors).toHaveLength(1);
    expect(await sql`select product_id from product_file_formats`).toHaveLength(0);
  });

  it('페이지 경계에서 일치 상품을 건너뛰거나 중복 표시하지 않는다', async () => {
    await sql`insert into products (id, slug, name, summary, logo_url, published_at)
      select 'p' || lpad(i::text, 2, '0'), 'page-' || i, 'Page ' || i, '', '', now() from generate_series(1, 25) i`;
    await sql`insert into product_file_formats (product_id, extension, action, source_url)
      select id, 'md', 'VIEW', 'https://example.com/md' from products where id like 'p%'`;
    const first = await find('md', 'VIEW');
    expect(first.errors).toBeUndefined();
    expect(first.data).toMatchObject({
      productsByFileFormat: {
        formatKnown: true,
        nextAfter: 'p24',
        products: Array.from({ length: 24 }, (_, index) => ({ id: `p${String(index + 1).padStart(2, '0')}` })),
      },
    });
    expect((await find('.MD', 'VIEW', 'p24')).data).toEqual({
      productsByFileFormat: {
        formatKnown: true,
        products: [{ id: 'p25', slug: 'page-25', name: 'Page 25', sourceUrl: 'https://example.com/md' }],
        nextAfter: null,
      },
    });
  });

  it('동시 입력은 각 상품과 동작을 보존하고 같은 동작을 중복 생성하지 않는다', async () => {
    await Promise.all([
      put('viewer', 'PDF', 'VIEW', 'https://example.com/first'),
      put('viewer', '.pdf', 'VIEW', 'https://example.com/second'),
      put('viewer', 'pdf', 'EDIT', 'https://example.com/edit'),
      put('editor', 'pdf', 'VIEW', 'https://example.com/other'),
    ]);
    const rows =
      await sql`select product_id, extension, action, source_url from product_file_formats order by product_id, action`;
    expect(rows).toHaveLength(3);
    expect(rows.map(row => [row.product_id, row.extension, row.action])).toEqual([
      ['editor', 'pdf', 'VIEW'],
      ['viewer', 'pdf', 'EDIT'],
      ['viewer', 'pdf', 'VIEW'],
    ]);
    expect(['https://example.com/first', 'https://example.com/second']).toContain(rows[2].source_url);
  });
});
