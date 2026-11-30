import 'reflect-metadata';
import {
  PostgresqlProductFlowRepository,
  PostgresqlProductRepository,
  PostgresqlProductScreenshotRepository,
} from '@darun/products-datasource';
import {
  GetProduct,
  GetProductScreenshots,
  GetPublishedProduct,
  GetVisualFlowById,
  GetVisualScreenshotById,
  ReorderProductScreenshots,
  ReplaceProductScreenshotImage,
} from '@darun/products-domain';
import {
  ProductQueryResolver,
  ProductScreenshotImageReplacementResolver,
  ProductScreenshotOrderMutationResolver,
  VisualFlowQueryResolver,
  VisualScreenshotQueryResolver,
} from '@darun/products-feature/server';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { Container } from 'typedi';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';
import { ProductContentSyncRegistrarToken } from '../../../libs/products/datasource/src/repositories/productContentSync';
import { ScreenshotCleanupQueueService } from '../../../libs/products/service/src/ScreenshotCleanupQueueService';
import { createCloudinaryScreenshotImages } from '../src/adapters/cloudinaryScreenshotImages';
import { registerProductContentSync } from '../src/adapters/PostgresqlProductContentSync';
import { PostgresqlProductVisibility } from '../src/adapters/PostgresqlProductVisibility';
import { PostgresqlScreenshotCleanup } from '../src/adapters/PostgresqlScreenshotCleanup';

const url = process.env.PRODUCT_SCREENSHOT_ORDER_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const productId = 'gallery';
const original = ['a', 'b', 'c'];
const originalCover = 'c';
const reordered = ['c', 'a', 'b'];
const replacementUrl = 'https://res.cloudinary.com/fixture/image/upload/v51/local/images/screenshots/gallery/new.png';
const replacementInput = {
  id: 'a',
  productId,
  expectedImageRevision: 1,
  imageUrl: replacementUrl,
  imageAlt: 'New checkout',
};
const replacementMutation = `
  mutation Replace($input: ReplaceProductScreenshotImageInput!) {
    replaceProductScreenshotImage(input: $input) { id imageUrl imageAlt }
  }
`;
const replacementReview = `{
  screenshotImageReplacementReview(productId: "gallery", id: "a") {
    imageRevision
    screenshot { id imageUrl imageAlt }
    flowSteps { flowId title position caption }
    history { imageRevision previousImageUrl imageUrl actorId replacedAt }
  }
}`;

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
  const deleteAsset = vi.fn<(imageUrl: string) => Promise<void>>();
  const diagnosticError = vi.fn<(message: string) => void>();
  let cleanup: PostgresqlScreenshotCleanup;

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
    cleanup = new PostgresqlScreenshotCleanup(db, { delete: deleteAsset }, new ScreenshotCleanupQueueService());
    const productRepository = new PostgresqlProductRepository(db);
    const screenshotsRepository = new PostgresqlProductScreenshotRepository(db);
    const query = Object.assign(Object.create(ProductQueryResolver.prototype), {
      productRepository,
      getProductUseCase: new GetProduct(productRepository),
      getPublishedProductUseCase: new GetPublishedProduct(productRepository),
      getProductScreenshotsUseCase: new GetProductScreenshots(screenshotsRepository),
    });
    const mutation = new ProductScreenshotOrderMutationResolver(new ReorderProductScreenshots(screenshotsRepository));
    const replacement = new ProductScreenshotImageReplacementResolver(
      new ReplaceProductScreenshotImage(screenshotsRepository, createCloudinaryScreenshotImages('fixture', 'local'))
    );
    const visualScreenshot = Object.assign(Object.create(VisualScreenshotQueryResolver.prototype), {
      getVisualScreenshotByIdUseCase: new GetVisualScreenshotById(screenshotsRepository),
    });
    const visualFlow = Object.assign(Object.create(VisualFlowQueryResolver.prototype), {
      getVisualFlowByIdUseCase: new GetVisualFlowById(new PostgresqlProductFlowRepository(db)),
    });
    const resolverInstances = new Map<unknown, object>([
      [ProductQueryResolver, query],
      [ProductScreenshotOrderMutationResolver, mutation],
      [ProductScreenshotImageReplacementResolver, replacement],
      [VisualScreenshotQueryResolver, visualScreenshot],
      [VisualFlowQueryResolver, visualFlow],
    ]);
    server = createServer({
      options: {
        resolvers: [
          ProductQueryResolver,
          ProductScreenshotOrderMutationResolver,
          ProductScreenshotImageReplacementResolver,
          VisualScreenshotQueryResolver,
          VisualFlowQueryResolver,
        ],
        container: { get: type => resolverInstances.get(type) },
        authChecker: createAuthChecker(),
      },
      config: {
        playground: false,
        plugins: [
          {
            async requestDidStart() {
              return {
                async didEncounterErrors({ errors }) {
                  for (const error of errors) diagnosticError(error.originalError?.message ?? error.message);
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
    Container.set(ProductContentSyncRegistrarToken, { register: registerProductContentSync });
    await sql`delete from product_content_sync_intents`;
    await sql`delete from product_screenshot_image_replacements`;
    await sql`delete from screenshot_cleanup_intents`;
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
    Container.remove(ProductContentSyncRegistrarToken);
    vi.unstubAllEnvs();
    await server?.stop();
    await sql?.end();
  });

  async function execute(
    query: string,
    variables: Record<string, unknown> = {},
    admin = true,
    actor = 'fixture-admin'
  ) {
    const { body } = await server.executeOperation(
      { query, variables },
      {
        contextValue: {
          getRoles: async () => (admin ? [AuthRole.Admin] : ['user']),
          getUserIdOrThrow: async () => actor,
        },
      }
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

  it('updates public screenshot and both flow images without replacing their IDs, steps or account save', async () => {
    await sql`update product_screenshots set priority = 7, platform = 'WEB', title = 'Checkout' where id = 'a'`;
    await sql`insert into product_flows (id, product_id, title, platform, flow_type)
      values ('checkout', 'gallery', 'Checkout', 'WEB', 'CHECKOUT'), ('sign-up', 'gallery', 'Sign up', 'WEB', 'SIGN_UP')`;
    await sql`insert into product_flow_steps (flow_id, screenshot_id, position, caption)
      values ('checkout', 'b', 0, 'Open cart'), ('checkout', 'a', 1, 'Pay'), ('sign-up', 'a', 0, 'Start')`;
    await sql`insert into visual_saves (id, user_id, screenshot_id) values ('saved-a', 'reader', 'a')`;
    const beforeReview = await execute(replacementReview);
    expect(beforeReview.errors).toBeUndefined();
    expect(beforeReview.data?.screenshotImageReplacementReview).toMatchObject({
      screenshot: { id: 'a', imageUrl: '/a.png' },
      imageRevision: 1,
      flowSteps: [
        { flowId: 'checkout', title: 'Checkout', position: 1, caption: 'Pay' },
        { flowId: 'sign-up', title: 'Sign up', position: 0, caption: 'Start' },
      ],
      history: [],
    });

    const otherUrl = replacementUrl.replace('new.png', 'other.png');
    const outcomes = await Promise.all([
      execute(replacementMutation, { input: replacementInput }, true, 'editor-one'),
      execute(
        replacementMutation,
        { input: { ...replacementInput, imageUrl: otherUrl, imageAlt: 'Other alt' } },
        true,
        'editor-two'
      ),
    ]);
    const winnerIndex = outcomes.findIndex(result => !result.errors);
    expect(winnerIndex).toBeGreaterThanOrEqual(0);
    expect(outcomes[1 - winnerIndex].errors?.[0]?.extensions.code).toBe('product-screenshot/image-changed');
    const saved = {
      id: 'a',
      imageUrl: winnerIndex === 0 ? replacementUrl : otherUrl,
      imageAlt: winnerIndex === 0 ? 'New checkout' : 'Other alt',
    };
    expect(outcomes[winnerIndex].data).toEqual({ replaceProductScreenshotImage: saved });

    const read = await execute(
      `{
      visualScreenshot(id: "a") { id imageUrl imageAlt }
      first: visualFlow(id: "checkout") { id steps { position caption screenshot { id imageUrl imageAlt } } }
      second: visualFlow(id: "sign-up") { id steps { position caption screenshot { id imageUrl imageAlt } } }
    }`,
      {},
      false
    );
    expect(read.errors).toBeUndefined();
    expect(read.data).toEqual({
      visualScreenshot: saved,
      first: {
        id: 'checkout',
        steps: [
          { position: 0, caption: 'Open cart', screenshot: { id: 'b', imageUrl: '/b.png', imageAlt: 'B' } },
          { position: 1, caption: 'Pay', screenshot: saved },
        ],
      },
      second: { id: 'sign-up', steps: [{ position: 0, caption: 'Start', screenshot: saved }] },
    });
    expect(await sql`select id, user_id, screenshot_id from visual_saves`).toEqual([
      { id: 'saved-a', user_id: 'reader', screenshot_id: 'a' },
    ]);
    expect(await sql`select priority, platform, title from product_screenshots where id = 'a'`).toEqual([
      { priority: 7, platform: 'WEB', title: 'Checkout' },
    ]);
    const afterReview = await execute(replacementReview);
    expect(afterReview.errors).toBeUndefined();
    expect(afterReview.data?.screenshotImageReplacementReview).toMatchObject({
      screenshot: saved,
      imageRevision: 2,
      history: [
        {
          imageRevision: 2,
          previousImageUrl: '/a.png',
          imageUrl: saved.imageUrl,
          actorId: winnerIndex === 0 ? 'editor-one' : 'editor-two',
          replacedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
        },
      ],
    });
    expect(await sql`select kind from product_content_sync_intents where product_id = ${productId}`).toEqual([
      { kind: 'search' },
    ]);
    expect(await sql`select id from screenshot_cleanup_intents`).toHaveLength(0);
  });

  it.each([
    (url: string) => url.replace('/v51/', '/w_360/f_auto/'),
    (url: string) => url.replace('/image/upload/v51/', '/w_360/f_auto/'),
    (url: string) => url.replace('/image/upload/', '/images/').replace(/\.png$/, '/legacy-title.png'),
    (url: string) => url.replace(/\.png$/, ''),
  ])('retains assets referenced by a legacy delivery URL (%#)', async aliasFor => {
    deleteAsset.mockClear();
    const previous = replacementUrl.replace('new.png', 'old.png-a1b2c3d4e5f6.png');
    const historicalAlias = aliasFor(previous);
    await sql`update product_screenshots set image_url = ${historicalAlias} where id = 'a'`;
    const result = await execute(replacementMutation, { input: replacementInput });
    expect(result.errors).toBeUndefined();
    await sql`insert into screenshot_cleanup_intents (id, screenshot_id, image_url)
      values ('shared-old-asset', 'previously-deleted-screen', ${previous.replace('/v51/', '/')}),
             ('shared-new-asset', 'another-deleted-screen', ${replacementUrl.replace('/v51/', '/')}),
             ('unreferenced-asset', 'unrelated-deleted-screen', '/unreferenced.png')`;
    await Promise.all([cleanup.execute('shared-old-asset'), cleanup.execute('shared-new-asset')]);
    expect(deleteAsset).not.toHaveBeenCalled();
    await cleanup.execute('unreferenced-asset');
    expect(deleteAsset).toHaveBeenCalledExactlyOnceWith('/unreferenced.png');
  });

  it('cannot restore a previous image through the replacement upload under another delivery URL', async () => {
    const previousImageUrl = replacementUrl.replace('new.png', 'old.png');
    const alias = previousImageUrl.replace('/v51/', '/w_300/v51/');
    await sql`update product_screenshots set image_url = ${alias} where id = 'a'`;
    const sameAsset = await execute(replacementMutation, {
      input: { ...replacementInput, imageUrl: previousImageUrl },
    });
    expect(sameAsset.errors?.[0]?.extensions.code).toBe('product/invalid-args');
    expect((await execute(replacementMutation, { input: replacementInput })).errors).toBeUndefined();
    const result = await execute(replacementMutation, {
      input: { ...replacementInput, expectedImageRevision: 2, imageUrl: previousImageUrl.replace('/v51/', '/v1/') },
    });
    expect(result.errors?.[0]?.extensions.code).toBe('product/invalid-args');
    expect(await sql`select image_url, image_revision from product_screenshots where id = 'a'`).toEqual([
      { image_url: replacementUrl, image_revision: 2 },
    ]);
  });

  it.each(['audit insert', 'screenshot update'] as const)(
    'keeps bound image values and actor out of a failed %s',
    async stage => {
      const previousImageUrl = 'https://fixture.invalid/old.png?token=fixture-history-access';
      const actor = 'fixture-audit-rejected';
      await sql`update product_screenshots set image_url = ${previousImageUrl} where id = 'a'`;
      if (stage === 'audit insert') {
        await sql`alter table product_screenshot_image_replacements add constraint fixture_actor_check
        check (actor_id <> 'fixture-audit-rejected')`;
      } else {
        await sql`alter table product_screenshots add constraint fixture_asset_check check (image_asset_key is null)`;
      }
      try {
        diagnosticError.mockClear();
        const result = await execute(replacementMutation, { input: replacementInput }, true, actor);
        expect(result.errors?.[0]?.extensions.code).toBe('product/update-failed');
        expect(diagnosticError).toHaveBeenCalledExactlyOnceWith('product/update-failed');
        expect(await sql`select image_url, image_revision from product_screenshots where id = 'a'`).toEqual([
          { image_url: previousImageUrl, image_revision: 1 },
        ]);
      } finally {
        if (stage === 'audit insert') {
          await sql`alter table product_screenshot_image_replacements drop constraint fixture_actor_check`;
        } else {
          await sql`alter table product_screenshots drop constraint fixture_asset_check`;
        }
      }
    }
  );

  it.each([
    replacementUrl.replace('/fixture/', '/other-cloud/'),
    replacementUrl.replace('/gallery/', '/different-product/'),
    replacementUrl.replace('/local/', '/prod/'),
    replacementUrl.replace('/screenshots/gallery/', '/logos/'),
  ])('rejects an uploaded URL outside the configured product folder (%s)', async imageUrl => {
    const result = await execute(replacementMutation, { input: { ...replacementInput, imageUrl } });
    expect(result.errors?.[0]?.extensions.code).toBe('product/invalid-args');
    expect(await sql`select image_url, image_revision from product_screenshots where id = 'a'`).toEqual([
      { image_url: '/a.png', image_revision: 1 },
    ]);
  });

  it('rejects unauthorized and foreign replacements and rolls back after intent registration fails', async () => {
    expect((await execute(replacementReview, {}, false)).errors?.[0]?.extensions.code).toBe('UNAUTHORIZED');
    expect((await execute(replacementMutation, { input: replacementInput }, false)).errors?.[0]?.extensions.code).toBe(
      'UNAUTHORIZED'
    );
    expect(
      (await execute(replacementMutation, { input: { ...replacementInput, productId: 'other' } })).errors?.[0]
        ?.extensions.code
    ).toBe('product-screenshot/not-found');
    expect(
      (
        await execute(replacementMutation, {
          input: { ...replacementInput, imageUrl: 'https://other.invalid/upload/test.png' },
        })
      ).errors?.[0]?.extensions.code
    ).toBe('product/invalid-args');

    Container.set(ProductContentSyncRegistrarToken, {
      register: async (...args: Parameters<typeof registerProductContentSync>) => {
        await registerProductContentSync(...args);
        throw new Error('simulated failure after intent registration');
      },
    });
    expect((await execute(replacementMutation, { input: replacementInput })).errors).toHaveLength(1);
    expect(await sql`select image_url, image_alt, image_revision from product_screenshots where id = 'a'`).toEqual([
      { image_url: '/a.png', image_alt: 'A', image_revision: 1 },
    ]);
    expect(await sql`select id from product_content_sync_intents`).toHaveLength(0);
    expect(await sql`select screenshot_id from product_screenshot_image_replacements`).toHaveLength(0);
    expect(await sql`select id from screenshot_cleanup_intents`).toHaveLength(0);
  });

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
