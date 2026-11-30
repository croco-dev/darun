import 'reflect-metadata';
import { PostgresqlProductRepository, PostgresqlProductScreenshotRepository } from '@darun/products-datasource';
import {
  GetProduct,
  GetProductScreenshots,
  GetPublishedProduct,
  ReorderProductScreenshots,
} from '@darun/products-domain';
import { ProductQueryResolver, ProductScreenshotOrderMutationResolver } from '@darun/products-feature/server';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';
import { PostgresqlProductVisibility } from '../src/adapters/PostgresqlProductVisibility';

const url = process.env.PRODUCT_SCREENSHOT_ORDER_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const productId = 'gallery';
const original = ['a', 'b', 'c'];
const originalCover = 'c';
const reordered = ['c', 'a', 'b'];

const reorderMutation = `
  mutation Reorder($productId: ID!, $orderedIds: [ID!]!, $expectedOrderIds: [ID!]!, $expectedCoverId: ID) {
    reorderProductScreenshots(
      productId: $productId, orderedIds: $orderedIds, expectedOrderIds: $expectedOrderIds, expectedCoverId: $expectedCoverId
    )
  }
`;

suite('product screenshot ordering through Apollo and PostgreSQL', () => {
  let sql: ReturnType<typeof postgres>;
  let server: ReturnType<typeof createServer>;
  let visibility: PostgresqlProductVisibility;

  beforeAll(async () => {
    vi.stubEnv('CURSOR_SIGNATURE_SECRET', 'screenshot-order-fixture-only');
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_screenshot_order') {
      throw new Error('Requires isolated local darun_screenshot_order database');
    }
    sql = postgres(url!, { connect_timeout: 5 });
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    visibility = new PostgresqlProductVisibility(db);
    const productRepository = new PostgresqlProductRepository(db);
    const screenshotsRepository = new PostgresqlProductScreenshotRepository(db);
    const query = Object.assign(Object.create(ProductQueryResolver.prototype), {
      productRepository,
      getProductUseCase: new GetProduct(productRepository),
      getPublishedProductUseCase: new GetPublishedProduct(productRepository),
      getProductScreenshotsUseCase: new GetProductScreenshots(screenshotsRepository),
    });
    const mutation = new ProductScreenshotOrderMutationResolver(new ReorderProductScreenshots(screenshotsRepository));
    server = createServer({
      options: {
        resolvers: [ProductQueryResolver, ProductScreenshotOrderMutationResolver],
        container: { get: type => (type === ProductQueryResolver ? query : mutation) },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 30_000);

  beforeEach(async () => {
    await sql`delete from product_flows`;
    await sql`delete from product_features`;
    await sql`delete from product_screenshots`;
    await sql`delete from products`;
    await sql`insert into products (id, slug, name, summary, description, logo_url, published_at)
      values ('gallery', 'gallery', 'Gallery', '', '', '', now()), ('other', 'other', 'Other', '', '', '', now())`;
    await sql`insert into product_screenshots (id, product_id, image_url, image_alt, priority)
      values ('c', 'gallery', '/c.png', 'C', 0), ('a', 'gallery', '/a.png', 'A', 0),
             ('b', 'gallery', '/b.png', 'B', 0), ('x', 'other', '/x.png', 'X', 9)`;
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await server?.stop();
    await sql?.end();
  });

  async function execute(query: string, variables: Record<string, unknown> = {}, admin = true) {
    const { body } = await server.executeOperation(
      { query, variables },
      { contextValue: { getRoles: async () => (admin ? [AuthRole.Admin] : ['user']) } }
    );
    if (body.kind !== 'single') throw new Error('Expected single GraphQL result');
    return body.singleResult;
  }

  function reorder(
    orderedIds = reordered,
    expectedOrderIds = original,
    expectedCoverId: string | null = originalCover,
    admin = true
  ) {
    return execute(reorderMutation, { productId, orderedIds, expectedOrderIds, expectedCoverId }, admin);
  }

  const priorities = () => sql`select id, priority from product_screenshots order by id`;

  it('publishes the new reading order, cover and previews while retaining screenshot metadata and content revision', async () => {
    await sql`update product_screenshots set priority = 1 where id = 'a'`;
    await sql`update product_screenshots set title = 'Checkout', platform = 'IOS', screen_type = 'CHECKOUT' where id = 'c'`;
    await sql`insert into product_screenshot_ui_elements (id, screenshot_id, element) values ('component', 'c', 'CARD')`;
    await sql`insert into product_features (id, product_id, name, emoji) values ('feature', 'gallery', 'Checkout', '💳')`;
    await sql`insert into product_feature_screenshot_refs (feature_id, product_screenshot_id, position)
      values ('feature', 'a', 0), ('feature', 'c', 1)`;
    await sql`insert into product_flows (id, product_id, title, platform, flow_type)
      values ('flow', 'gallery', 'Checkout', 'IOS', 'CHECKOUT')`;
    await sql`insert into product_flow_steps (flow_id, screenshot_id, position, caption)
      values ('flow', 'a', 0, 'Start'), ('flow', 'c', 1, 'Pay')`;
    const adminQuery = '{ tempProductBySlug(slug: "gallery") { screenshots { id } coverScreenshot { id } } }';
    const initial = await execute(adminQuery);
    expect(initial.errors).toBeUndefined();
    expect(initial.data).toEqual({
      tempProductBySlug: { screenshots: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], coverScreenshot: { id: 'a' } },
    });
    const before = await sql`select content_revision from products where id = ${productId}`;
    const metadata = () => sql`select to_jsonb(screenshot) - 'priority' as metadata
      from product_screenshots as screenshot order by id`;
    const beforeMetadata = await metadata();

    const result = await reorder(reordered, original, 'a');
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ reorderProductScreenshots: true });

    const screenshots = reordered.map(id => ({ id }));
    const coverScreenshot = { id: reordered[0] };
    const adminRead = await execute(adminQuery);
    expect(adminRead.errors).toBeUndefined();
    expect(adminRead.data).toEqual({ tempProductBySlug: { screenshots, coverScreenshot } });

    const publicRead = await execute(
      `{
      productBySlug(slug: "gallery") { screenshots { id } }
      visualApps(productSlug: "gallery", first: 3) { edges { node { coverScreenshot { id } previewScreenshots { id } } } }
    }`,
      {},
      false
    );
    expect(publicRead.errors).toBeUndefined();
    expect(publicRead.data).toEqual({
      productBySlug: { screenshots },
      visualApps: { edges: [{ node: { coverScreenshot, previewScreenshots: screenshots } }] },
    });
    expect(await priorities()).toEqual([
      { id: 'a', priority: 2 },
      { id: 'b', priority: 1 },
      { id: 'c', priority: 3 },
      { id: 'x', priority: 9 },
    ]);
    expect(await metadata()).toEqual(beforeMetadata);
    expect(await sql`select screenshot_id, element from product_screenshot_ui_elements`).toEqual([
      { screenshot_id: 'c', element: 'CARD' },
    ]);
    expect(
      await sql`select feature_id, product_screenshot_id, position from product_feature_screenshot_refs order by position`
    ).toEqual([
      { feature_id: 'feature', product_screenshot_id: 'a', position: 0 },
      { feature_id: 'feature', product_screenshot_id: 'c', position: 1 },
    ]);
    expect(
      await sql`select flow_id, screenshot_id, position, caption from product_flow_steps order by position`
    ).toEqual([
      { flow_id: 'flow', screenshot_id: 'a', position: 0, caption: 'Start' },
      { flow_id: 'flow', screenshot_id: 'c', position: 1, caption: 'Pay' },
    ]);
    expect(await sql`select content_revision from products where id = ${productId}`).toEqual(before);
    expect(await sql`select id from product_content_sync_intents where product_id = ${productId}`).toHaveLength(0);
  });

  it('rejects unauthorized, duplicate, missing and foreign IDs without changing any priorities', async () => {
    const before = await priorities();
    expect((await reorder(reordered, original, originalCover, false)).errors?.[0]?.extensions?.code).toBe(
      'UNAUTHORIZED'
    );
    for (const ids of [
      ['c', 'c', 'a'],
      ['c', 'a'],
      ['c', 'x', 'a'],
    ]) {
      expect((await reorder(ids)).errors?.[0]?.extensions?.code).toBe('product/invalid-args');
    }
    for (const cover of [null, 'x']) {
      expect((await reorder(reordered, original, cover)).errors?.[0]?.extensions?.code).toBe(
        'product-screenshot/order-changed'
      );
    }
    expect((await reorder(['x', 'c', 'a'], ['a', 'x', 'c'])).errors?.[0]?.extensions?.code).toBe(
      'product-screenshot/order-changed'
    );
    expect(await priorities()).toEqual(before);
  });

  it('keeps a paused gallery private after an admin changes the order', async () => {
    await sql`update products set visibility_paused = true where id = ${productId}`;
    const before = await visibility.findBySlug('gallery');
    expect(before).toMatchObject({ paused: true, revision: '0' });

    const saved = await reorder();
    expect(saved.errors).toBeUndefined();
    expect(saved.data).toEqual({ reorderProductScreenshots: true });
    expect(await visibility.findBySlug('gallery')).toMatchObject({ paused: true, revision: '1' });
    await expect(
      visibility.change({
        productId,
        expectedRevision: BigInt(before!.revision),
        requestId: 'resume-old-gallery',
        visible: true,
        reason: null,
        editorId: 'fixture-admin',
      })
    ).rejects.toMatchObject({ extensions: { code: 'PRODUCT_VISIBILITY_STALE' } });

    const admin = await execute('{ tempProductBySlug(slug: "gallery") { screenshots { id } coverScreenshot { id } } }');
    expect(admin.errors).toBeUndefined();
    expect(admin.data).toEqual({
      tempProductBySlug: { screenshots: reordered.map(id => ({ id })), coverScreenshot: { id: reordered[0] } },
    });

    const publicRead = await execute(
      `{
        productBySlug(slug: "gallery") { screenshots { id } }
        visualApps(productSlug: "gallery", first: 3) { edges { node { coverScreenshot { id } } } }
      }`,
      {},
      false
    );
    expect(publicRead.errors).toBeUndefined();
    expect(publicRead.data).toEqual({ productBySlug: null, visualApps: { edges: [] } });
  });

  it('rejects a stale tail order while cover and gallery membership stay the same', async () => {
    expect((await reorder()).errors).toBeUndefined();
    const revised = ['c', 'b', 'a'];
    expect((await reorder(revised, reordered, 'c')).errors).toBeUndefined();
    const afterSave = await priorities();
    expect((await reorder(reordered, reordered, 'c')).errors?.[0]?.extensions?.code).toBe(
      'product-screenshot/order-changed'
    );
    expect(await priorities()).toEqual(afterSave);
    expect(await visibility.findBySlug('gallery')).toMatchObject({ revision: '2' });
    expect((await reorder(revised, revised, 'c')).errors).toBeUndefined();
    expect(await visibility.findBySlug('gallery')).toMatchObject({ revision: '2' });
  });

  it('leaves legacy priorities and Visual previews intact when the order and cover do not change', async () => {
    await sql`update product_screenshots set priority = 1 where id = 'a'`;
    const before = await priorities();
    const readPreviews = () =>
      execute(
        '{ visualApps(productSlug: "gallery", first: 3) { edges { node { previewScreenshots { id } } } } }',
        {},
        false
      );
    const initial = await readPreviews();
    expect(initial.errors).toBeUndefined();
    expect(initial.data).toEqual({
      visualApps: { edges: [{ node: { previewScreenshots: ['a', 'c', 'b'].map(id => ({ id })) } }] },
    });

    const saved = await reorder(original, original, 'a');
    expect(saved.errors).toBeUndefined();
    expect(saved.data).toEqual({ reorderProductScreenshots: true });
    expect(await priorities()).toEqual(before);
    expect(await readPreviews()).toEqual(initial);
    expect(await visibility.findBySlug('gallery')).toMatchObject({ revision: '0' });
  });

  it('rejects a stale draft after a cover-only change leaves the legacy gallery ID order intact', async () => {
    const saved = await reorder(original);
    expect(saved.errors).toBeUndefined();
    expect(saved.data).toEqual({ reorderProductScreenshots: true });
    const afterSave = await priorities();
    expect((await reorder()).errors?.[0]?.extensions?.code).toBe('product-screenshot/order-changed');
    expect(await priorities()).toEqual(afterSave);
    const retried = await reorder(reordered, original, 'a');
    expect(retried.errors).toBeUndefined();
    expect(retried.data).toEqual({ reorderProductScreenshots: true });
  });

  it('accepts only one concurrent reorder from the same snapshot and detects an added or removed screenshot', async () => {
    const otherOrder = ['b', 'a', 'c'];
    const results = await Promise.all([reorder(), reorder(otherOrder)]);
    const winningIndex = results.findIndex(result => result.data?.reorderProductScreenshots === true);
    expect(winningIndex).toBeGreaterThanOrEqual(0);
    expect(results[1 - winningIndex].errors?.[0]?.extensions?.code).toBe('product-screenshot/order-changed');
    const winningOrder = [reordered, otherOrder][winningIndex];
    expect(
      (await sql`select id from product_screenshots where product_id = ${productId} order by priority desc`).map(
        row => row.id
      )
    ).toEqual(winningOrder);

    await sql`insert into product_screenshots (id, product_id, image_url, image_alt) values ('d', ${productId}, '/d.png', 'D')`;
    const afterAdd = await priorities();
    expect((await reorder(original, winningOrder, winningOrder[0])).errors?.[0]?.extensions?.code).toBe(
      'product-screenshot/order-changed'
    );
    expect(await priorities()).toEqual(afterAdd);

    await sql`delete from product_screenshots where id in ('d', ${winningOrder[2]})`;
    const afterDelete = await priorities();
    expect((await reorder(original, winningOrder, winningOrder[0])).errors?.[0]?.extensions?.code).toBe(
      'product-screenshot/order-changed'
    );
    expect(await priorities()).toEqual(afterDelete);
  });

  it('leaves the full old order intact when the database rejects a priority change', async () => {
    const before = await priorities();
    await sql`alter table product_screenshots add constraint fixture_priority_failure check (id <> 'b' or priority = 0)`;
    try {
      expect((await reorder()).errors?.[0]?.extensions?.code).toBe('INTERNAL_SERVER_ERROR');
      expect(await priorities()).toEqual(before);
    } finally {
      await sql`alter table product_screenshots drop constraint fixture_priority_failure`;
    }
  });

  it('waits for a Product-first membership write and then rejects the old order', async () => {
    const before = await priorities();
    let pendingReorder: ReturnType<typeof reorder> | undefined;
    await sql.begin(async tx => {
      const [owner] = await tx<{ pid: number }[]>`
        select pg_backend_pid() as pid from products where id = ${productId} for update
      `;
      await tx`insert into product_screenshots (id, product_id, image_url, image_alt)
        values ('d', ${productId}, '/d.png', 'D')`;
      pendingReorder = reorder();
      await vi.waitFor(
        async () => {
          const [row] = await sql<{ blocked: boolean }[]>`
            select exists (
              select 1 from pg_stat_activity where ${owner.pid} = any(pg_blocking_pids(pid))
            ) as blocked
          `;
          expect(row.blocked).toBe(true);
        },
        { timeout: 2000, interval: 10 }
      );
    });
    expect((await pendingReorder)?.errors?.[0]?.extensions?.code).toBe('product-screenshot/order-changed');
    expect(await priorities()).toEqual([...before.slice(0, 3), { id: 'd', priority: 0 }, before[3]]);
  });
});
