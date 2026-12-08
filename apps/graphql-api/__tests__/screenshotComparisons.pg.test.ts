import 'reflect-metadata';
import { PostgresqlProductScreenshotRepository, PostgresqlScreenshotComparisons } from '@darun/products-datasource';
import { DeleteProductScreenshot } from '@darun/products-domain';
import { ProductMutationResolver } from '@darun/products-feature/server';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { Container } from 'typedi';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ProductContentSyncRegistrarToken } from '../../../libs/products/datasource/src/repositories/productContentSync';
import { registerProductContentSync } from '../src/adapters/PostgresqlProductContentSync';
import { ScreenshotComparisonsResolver } from '../src/app/graphql/ScreenshotComparisons.resolver';
import { createGraphQLDiagnostics } from '../src/app/graphqlDiagnostics';

const url = process.env['SCREENSHOT_COMPARISON_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;

const productId = 'comparison-product';
const normal = { screenshotId: 'normal', imageRevision: 1, label: '정상' };
const empty = { screenshotId: 'empty', imageRevision: 1, label: '빈 상태' };
const errorState = { screenshotId: 'error', imageRevision: 1, label: '오류' };
const tablet = { screenshotId: 'tablet', imageRevision: 1, label: '태블릿' };
const initial = {
  id: randomUUID(),
  productId,
  title: '검색 상태 비교',
  purpose: '검색 결과와 오류의 차이',
  expectedRevision: 0,
  items: [empty, errorState, normal],
};

const save = `mutation($draft: ScreenshotComparisonDraftInput!) { saveScreenshotComparison(draft: $draft) }`;
const remove = `mutation($id: ID!, $productId: ID!, $revision: Int!) {
  removeScreenshotComparison(id: $id, productId: $productId, expectedRevision: $revision)
}`;
const publicRead = `query($screenshotId: ID!) {
  visualScreenshotComparisons(screenshotId: $screenshotId) {
    id title purpose items { screenshotId label imageUrl imageAlt }
  }
}`;
const publicIndex = `query($after: ID) {
  visualScreenshotComparisonIndex(after: $after) {
    nodes { id title items { screenshotId label imageUrl imageAlt } }
    next
  }
}`;
const publicDetail = `query($id: ID!) {
  visualScreenshotComparison(id: $id) { id title purpose items { screenshotId label imageUrl imageAlt } }
}`;
const adminRead = `query($productId: ID!) {
  adminScreenshotComparisonEditor(productId: $productId) {
    groups { id title purpose revision items { screenshotId imageRevision label } }
    screenshots { id imageRevision }
  }
}`;
const references = `query($screenshotId: ID!) { adminScreenshotComparisonReferences(screenshotId: $screenshotId) }`;
const deleteScreen = `mutation($id: String!) { deleteProductScreenshot(id: $id) { success } }`;

suite('Screenshot comparison through Apollo and PostgreSQL', () => {
  let sql: ReturnType<typeof postgres>;
  let server: ReturnType<typeof createServer>;

  beforeAll(async () => {
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_screenshot_comparison' || target.search) {
      throw new Error('Requires isolated local darun_screenshot_comparison database');
    }
    sql = postgres(url!, { connect_timeout: 5, max: 5 });
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    const comparisons = new ScreenshotComparisonsResolver(new PostgresqlScreenshotComparisons(db));
    Container.set(ProductContentSyncRegistrarToken, { register: registerProductContentSync });
    const unused = undefined as never;
    const deletion = new ProductMutationResolver(
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      new DeleteProductScreenshot(new PostgresqlProductScreenshotRepository(db)),
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused
    );
    server = createServer({
      options: {
        resolvers: [ScreenshotComparisonsResolver, ProductMutationResolver],
        container: { get: target => (target === ScreenshotComparisonsResolver ? comparisons : deletion) },
        authChecker: createAuthChecker(),
      },
      config: { playground: false, plugins: [createGraphQLDiagnostics()] },
    });
    await server.start();
  }, 30_000);

  beforeEach(async () => {
    await sql`delete from product_screenshot_comparisons`;
    await sql`delete from product_flows`;
    await sql`delete from product_screenshots`;
    await sql`delete from products`;
    await sql`insert into products (id, slug, name, summary, logo_url, published_at)
      values (${productId}, ${productId}, '상품', '', '', '2026-01-01'), ('other', 'other', '다른 상품', '', '', null)`;
    await sql`insert into product_screenshots (id, product_id, image_url, image_alt)
      values ('normal', ${productId}, 'https://example.com/same.png', '결과 목록'),
             ('empty', ${productId}, 'https://example.com/same.png', '결과 없음'),
             ('error', ${productId}, 'https://example.com/error.png', '서비스 오류'),
             ('tablet', ${productId}, 'https://example.com/tablet.png', '태블릿 화면'),
             ('other', 'other', 'https://example.com/private.png', '다른 상품 화면')`;
  });

  afterAll(async () => {
    Container.remove(ProductContentSyncRegistrarToken);
    await server?.stop();
    await sql?.end({ timeout: 5 });
  });

  async function run(query: string, variables: Record<string, unknown>, admin = false) {
    const result = await server.executeOperation(
      { query, variables },
      { contextValue: { getRoles: async () => (admin ? [AuthRole.Admin] : []) } }
    );
    if (result.body.kind !== 'single') throw new Error('Expected single result');
    return result.body.singleResult;
  }

  async function create(draft = initial) {
    const result = await run(save, { draft }, true);
    expect(result.errors).toBeUndefined();
    const id = result.data?.['saveScreenshotComparison'];
    if (typeof id !== 'string') throw new Error('Missing comparison ID');
    return id;
  }

  it('keeps distinct screen IDs even for a shared image URL and returns the saved order and labels', async () => {
    const id = await create();
    expect(await run(adminRead, { productId }, true)).toMatchObject({
      data: {
        adminScreenshotComparisonEditor: { groups: [{ id, title: initial.title, revision: 1, items: initial.items }] },
      },
    });
    const data = await run(publicRead, { screenshotId: normal.screenshotId });
    expect(data).toMatchObject({
      data: {
        visualScreenshotComparisons: [
          {
            id,
            purpose: initial.purpose,
            items: [
              {
                screenshotId: 'empty',
                label: '빈 상태',
                imageUrl: 'https://example.com/same.png',
                imageAlt: '결과 없음',
              },
              { screenshotId: 'error', label: '오류', imageAlt: '서비스 오류' },
              {
                screenshotId: 'normal',
                label: '정상',
                imageUrl: 'https://example.com/same.png',
                imageAlt: '결과 목록',
              },
            ],
          },
        ],
      },
    });
    expect(await run(publicRead, { screenshotId: tablet.screenshotId })).toMatchObject({
      data: { visualScreenshotComparisons: [] },
    });
    expect((await run(adminRead, { productId })).errors).toHaveLength(1);
    expect((await run(references, { screenshotId: normal.screenshotId })).errors).toHaveLength(1);
    expect((await run(save, { draft: initial })).errors).toHaveLength(1);
    expect((await run(remove, { id, productId, revision: 1 })).errors).toHaveLength(1);
    await sql`update products set visibility_paused = true where id = ${productId}`;
    expect(await run(publicRead, { screenshotId: normal.screenshotId })).toMatchObject({
      data: { visualScreenshotComparisons: [] },
    });
    await sql`update products set published_at = null, visibility_paused = false where id = ${productId}`;
    expect(await run(publicRead, { screenshotId: normal.screenshotId })).toMatchObject({
      data: { visualScreenshotComparisons: [] },
    });
    expect(await run(adminRead, { productId }, true)).toMatchObject({
      data: { adminScreenshotComparisonEditor: { groups: [{ id }] } },
    });
  });

  it('lists two current screens per group and reads only the comparison at the requested address', async () => {
    const id = '10000000-0000-4000-8000-000000000001';
    const secondId = '20000000-0000-4000-8000-000000000001';
    const privateId = '30000000-0000-4000-8000-000000000001';
    const blankId = '40000000-0000-4000-8000-000000000001';
    const blank = { screenshotId: 'blank', imageRevision: 1, label: '표시할 수 없는 화면' };
    const whitespace = { screenshotId: 'whitespace', imageRevision: 1, label: '주소에 공백만 있는 화면' };
    await sql`insert into product_screenshots (id, product_id, image_url, image_alt)
      values ('blank', ${productId}, '', '이미지 주소 없음'),
             ('whitespace', ${productId}, ${' \t\n'}, '공백뿐인 이미지 주소'),
             ('other2', 'other', 'https://example.com/private2.png', '비공개 화면 2')`;
    await create({ ...initial, id, items: [blank, empty, tablet, errorState] });
    await create({ ...initial, id: secondId, title: '기기별 결과', items: [tablet, normal, errorState] });
    await create({ ...initial, id: blankId, title: '표시할 수 없는 묶음', items: [blank, whitespace, normal] });
    await create({
      ...initial,
      id: privateId,
      productId: 'other',
      title: '비공개 비교',
      items: [
        { ...normal, screenshotId: 'other' },
        { ...empty, screenshotId: 'other2' },
      ],
    });

    await sql`update product_screenshots set image_revision = 2, image_url = 'https://example.com/replaced.png'
      where id = 'empty'`;
    const index = await run(publicIndex, {});
    expect(index).toEqual({
      data: {
        visualScreenshotComparisonIndex: {
          nodes: [
            {
              id,
              title: initial.title,
              items: [
                {
                  screenshotId: 'tablet',
                  label: '태블릿',
                  imageUrl: 'https://example.com/tablet.png',
                  imageAlt: '태블릿 화면',
                },
                {
                  screenshotId: 'error',
                  label: '오류',
                  imageUrl: 'https://example.com/error.png',
                  imageAlt: '서비스 오류',
                },
              ],
            },
            {
              id: secondId,
              title: '기기별 결과',
              items: [
                {
                  screenshotId: 'tablet',
                  label: '태블릿',
                  imageUrl: 'https://example.com/tablet.png',
                  imageAlt: '태블릿 화면',
                },
                {
                  screenshotId: 'normal',
                  label: '정상',
                  imageUrl: 'https://example.com/same.png',
                  imageAlt: '결과 목록',
                },
              ],
            },
          ],
          next: null,
        },
      },
    });
    const detail = (id: string) => run(publicDetail, { id });
    expect(await detail(id)).toMatchObject({
      data: {
        visualScreenshotComparison: {
          id,
          items: [{ screenshotId: 'tablet' }, { screenshotId: 'error' }],
        },
      },
    });
    const missing = { data: { visualScreenshotComparison: null } };
    expect(await detail(privateId)).toEqual(missing);
    expect(await detail(blankId)).toEqual(missing);
    expect(await detail('invalid-id')).toEqual(missing);

    expect(await run(remove, { id, productId, revision: 1 }, true)).toEqual({
      data: { removeScreenshotComparison: true },
    });
    expect(await detail(id)).toEqual(missing);
    expect(await detail(secondId)).toMatchObject({ data: { visualScreenshotComparison: { id: secondId } } });
    expect(await run(publicIndex, {})).toMatchObject({
      data: { visualScreenshotComparisonIndex: { nodes: [{ id: secondId }], next: null } },
    });
    expect(await run(publicRead, { screenshotId: tablet.screenshotId })).toMatchObject({
      data: { visualScreenshotComparisons: [{ id: secondId }] },
    });
    await sql`update products set visibility_paused = true where id = ${productId}`;
    expect(await detail(secondId)).toEqual(missing);
    expect(await run(publicIndex, {})).toEqual({
      data: { visualScreenshotComparisonIndex: { nodes: [], next: null } },
    });
  });

  it('pages by eligible groups and continues after the group at the cursor becomes unavailable', async () => {
    const ids = Array.from({ length: 25 }, (_, i) => `10000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`);
    const invalid = '10000000-0000-4000-8000-000000000000';
    await create({ ...initial, id: invalid, items: [empty, normal] });
    for (const id of ids) {
      await create({ ...initial, id, items: [errorState, normal] });
    }
    await sql`update product_screenshots set image_revision = 2 where id = 'empty'`;
    expect(await run(publicDetail, { id: invalid })).toEqual({ data: { visualScreenshotComparison: null } });

    const query = `query($after: ID) {
      visualScreenshotComparisonIndex(after: $after) { nodes { id } next }
    }`;
    const cursor = ids[23];
    expect(await run(query, {})).toEqual({
      data: { visualScreenshotComparisonIndex: { nodes: ids.slice(0, 24).map(id => ({ id })), next: cursor } },
    });
    const removed = await run(remove, { id: cursor, productId, revision: 1 }, true);
    expect(removed.errors).toBeUndefined();
    expect(await run(query, { after: cursor })).toEqual({
      data: { visualScreenshotComparisonIndex: { nodes: [{ id: ids[24] }], next: null } },
    });
    expect(await run(query, { after: 'invalid-id' })).toMatchObject({
      errors: [{ extensions: { code: 'BAD_USER_INPUT' } }],
    });
  });

  it('rejects invalid membership, counts, and an outdated group version without changing the stored group', async () => {
    const id = await create();
    for (const items of [
      [normal],
      [normal, empty, errorState, tablet, { ...normal, screenshotId: 'other' }],
      [normal, normal],
      [normal, { ...normal, screenshotId: 'other' }],
      [normal, { ...empty, screenshotId: 'missing' }],
    ]) {
      expect(await run(save, { draft: { ...initial, id, expectedRevision: 1, items } }, true)).toMatchObject({
        errors: [{ extensions: { code: 'BAD_USER_INPUT' } }],
      });
    }
    const drafts = [
      [normal, empty],
      [tablet, normal, empty, errorState],
    ].map(items => ({ draft: { ...initial, id, expectedRevision: 1, items } }));
    const results = await Promise.all(drafts.map(variables => run(save, variables, true)));
    expect(results.filter(result => result.data?.['saveScreenshotComparison'] === id)).toHaveLength(1);
    expect(results.find(result => result.errors)).toMatchObject({ errors: [{ extensions: { code: 'CONFLICT' } }] });
    const winner = results.findIndex(result => !result.errors);
    expect(await run(adminRead, { productId }, true)).toMatchObject({
      data: { adminScreenshotComparisonEditor: { groups: [{ id, revision: 2, items: drafts[winner]?.draft.items }] } },
    });
    expect(await run(remove, { id, productId, revision: 1 }, true)).toMatchObject({
      errors: [{ extensions: { code: 'CONFLICT' } }],
    });
  });

  it('returns the same comparison when an administrator retries a create whose result was lost', async () => {
    const variables = { draft: initial };
    const first = await run(save, variables, true);
    const retry = await run(save, variables, true);
    expect(first.errors).toBeUndefined();
    expect(retry).toEqual(first);
    expect(await sql`select id from product_screenshot_comparisons`).toEqual([{ id: initial.id }]);
    expect(await run(save, { draft: { ...initial, title: '다른 내용' } }, true)).toMatchObject({
      errors: [{ extensions: { code: 'CONFLICT' } }],
    });
    expect(await run(save, { draft: { ...initial, items: [...initial.items].reverse() } }, true)).toMatchObject({
      errors: [{ extensions: { code: 'CONFLICT' } }],
    });
    expect(await run(adminRead, { productId }, true)).toMatchObject({
      data: { adminScreenshotComparisonEditor: { groups: [{ id: initial.id, revision: 1, items: initial.items }] } },
    });
  });

  it('never republishes an unlinked group when a previous create arrives again', async () => {
    const id = await create();
    expect(await run(remove, { id, productId, revision: 1 }, true)).toMatchObject({
      data: { removeScreenshotComparison: true },
    });

    expect(await run(save, { draft: initial }, true)).toMatchObject({
      errors: [{ extensions: { code: 'CONFLICT' } }],
    });
    expect(await run(save, { draft: { ...initial, expectedRevision: 1 } }, true)).toMatchObject({
      errors: [{ extensions: { code: 'CONFLICT' } }],
    });
    expect(await run(adminRead, { productId }, true)).toMatchObject({
      data: { adminScreenshotComparisonEditor: { groups: [] } },
    });
    expect(await run(publicRead, { screenshotId: 'normal' })).toMatchObject({
      data: { visualScreenshotComparisons: [] },
    });
    expect(await run(references, { screenshotId: 'normal' }, true)).toMatchObject({
      data: { adminScreenshotComparisonReferences: [] },
    });
    expect(await sql`select id from product_screenshots order by id`).toHaveLength(5);
  });

  it('hides changed images and restores them only when the current image and label are reviewed', async () => {
    const id = await create();
    await sql`update product_screenshots set image_revision = 2, image_alt = '교체된 빈 화면' where id = 'empty'`;
    const read = (screenshotId: string) => run(publicRead, { screenshotId });
    expect(await read('normal')).toMatchObject({
      data: { visualScreenshotComparisons: [{ items: [{ screenshotId: 'error' }, { screenshotId: 'normal' }] }] },
    });
    expect(await read('empty')).toMatchObject({ data: { visualScreenshotComparisons: [] } });
    expect(
      await run(
        save,
        { draft: { ...initial, id, expectedRevision: 1, items: [{ ...empty, label: '갱신 시도' }, normal] } },
        true
      )
    ).toMatchObject({
      errors: [{ extensions: { code: 'CONFLICT' } }],
    });
    expect(await run(adminRead, { productId }, true)).toMatchObject({
      data: { adminScreenshotComparisonEditor: { groups: [{ id, revision: 1, items: initial.items }] } },
    });
    expect(
      await run(save, { draft: { ...initial, id, expectedRevision: 1, items: [empty, normal] } }, true)
    ).toMatchObject({
      data: { saveScreenshotComparison: id },
    });
    expect(await read('normal')).toMatchObject({ data: { visualScreenshotComparisons: [] } });
    const confirmed = { ...empty, imageRevision: 2, label: '새 빈 상태' };
    expect(
      await run(save, { draft: { ...initial, id, expectedRevision: 2, items: [confirmed, normal] } }, true)
    ).toMatchObject({
      data: { saveScreenshotComparison: id },
    });
    expect(await read('normal')).toMatchObject({
      data: {
        visualScreenshotComparisons: [
          {
            items: [
              { screenshotId: 'empty', label: '새 빈 상태', imageAlt: '교체된 빈 화면' },
              { screenshotId: 'normal' },
            ],
          },
        ],
      },
    });
  });

  it('names linked groups at preflight and again under lock and leaves screenshot and flow rows intact on unlink', async () => {
    const id = await create();
    await sql`insert into product_flows (id, product_id, title, platform, flow_type)
      values ('fixture-flow', ${productId}, '검색 플로', 'WEB', 'SEARCH')`;
    await sql`update product_screenshots set platform = 'WEB' where id = 'normal'`;
    await sql`insert into product_flow_steps (flow_id, position, screenshot_id) values ('fixture-flow', 0, 'normal')`;
    expect(await run(references, { screenshotId: 'normal' }, true)).toMatchObject({
      data: { adminScreenshotComparisonReferences: [initial.title] },
    });
    expect(await run(deleteScreen, { id: 'normal' }, true)).toMatchObject({
      errors: [
        {
          message: expect.stringContaining(initial.title),
          extensions: { code: 'product-screenshot/used-by-comparisons' },
        },
      ],
    });
    expect(await run(remove, { id, productId, revision: 1 }, true)).toMatchObject({
      data: { removeScreenshotComparison: true },
    });
    expect(await sql`select screenshot_id from product_flow_steps where flow_id = 'fixture-flow'`).toEqual([
      { screenshot_id: 'normal' },
    ]);
    expect(await sql`select id from product_screenshots order by id`).toHaveLength(5);
    expect(await run(references, { screenshotId: 'normal' }, true)).toMatchObject({
      data: { adminScreenshotComparisonReferences: [] },
    });
  });

  it('serializes new references against deletion and never leaves a dangling screenshot', async () => {
    const draft = { ...initial, items: [normal, empty] };
    const [saved, deleted] = await Promise.all([run(save, { draft }, true), run(deleteScreen, { id: 'empty' }, true)]);
    expect(Number(!saved.errors) + Number(!deleted.errors)).toBe(1);
    if (!saved.errors) {
      expect(deleted).toMatchObject({ errors: [{ extensions: { code: 'product-screenshot/used-by-comparisons' } }] });
      expect(await sql`select id from product_screenshots where id = 'empty'`).toHaveLength(1);
    } else {
      expect(saved).toMatchObject({ errors: [{ extensions: { code: 'BAD_USER_INPUT' } }] });
      expect(await sql`select * from product_screenshot_comparisons`).toHaveLength(0);
      expect(await sql`select id from product_screenshots where id = 'empty'`).toHaveLength(0);
    }
  });
});
