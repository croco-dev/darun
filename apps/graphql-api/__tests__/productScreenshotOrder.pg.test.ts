import 'reflect-metadata';
import {
  PostgresqlProductDescriptionEvidenceAssembler,
  PostgresqlProductFlowRepository,
  PostgresqlProductRepository,
  PostgresqlProductScreenshotRepository,
} from '@darun/products-datasource';
import {
  AddProductScreenshot,
  GetProduct,
  GetProductScreenshots,
  GetPublishedProduct,
  GetVisualFlowById,
  GetVisualScreenshotById,
  GetVisualScreenshots,
  ManageScreenshotVisibleText,
  ReorderProductScreenshots,
  ReplaceProductScreenshotImage,
  UpdateProductScreenshot,
} from '@darun/products-domain';
import {
  ProductMutationResolver,
  ProductQueryResolver,
  ProductScreenshotImageReplacementResolver,
  ProductScreenshotOrderMutationResolver,
  ScreenshotFieldResolver,
  ScreenshotVisibleTextResolver,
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

const textMutation = `
  mutation EditText($input: UpdateScreenshotVisibleTextInput!) {
    updateScreenshotVisibleText(input: $input) {
      id imageAlt imageRevision visibleText basedOnImageRevision textVersion
    }
  }
`;
const textReview = `
  query ReviewText($productId: ID!, $id: ID!) {
    adminScreenshotVisibleText(productId: $productId, id: $id) {
      id imageAlt imageRevision visibleText basedOnImageRevision textVersion writingExamples { intent excerpt }
    }
  }
`;
const publicText = `query ReadText($id: String!) { visualScreenshot(id: $id) { imageAlt visibleText } }`;
const writingExamplesQuery = `
  query WritingExamples($intent: VisualWritingIntent!, $after: String) {
    visualWritingExamples(intent: $intent, after: $after) {
      nodes { id excerpt productName screenshotId screenshotTitle imageAlt }
      next
    }
  }
`;
const textSearch = `
  query FindText($query: String!, $platform: VisualPlatform, $sort: VisualSort, $after: String, $page: Int) {
    visualScreenshots(query: $query, platform: $platform, sort: $sort, after: $after, page: $page, first: 1) {
      totalCount
      edges { node { id } }
      pageInfo { endCursor hasNextPage }
    }
  }
`;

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
  let evidence: PostgresqlProductDescriptionEvidenceAssembler;
  let visualFlowById: GetVisualFlowById;
  let productRepository: PostgresqlProductRepository;
  let screenshotRepository: PostgresqlProductScreenshotRepository;

  beforeAll(async () => {
    vi.stubEnv('CURSOR_SIGNATURE_SECRET', 'screenshot-order-fixture-only');
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_screenshot_order') {
      throw new Error('Requires isolated local darun_screenshot_order database');
    }
    sql = postgres(url!, { connect_timeout: 5 });
    const db = drizzle(sql);
    evidence = new PostgresqlProductDescriptionEvidenceAssembler(db);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    visibility = new PostgresqlProductVisibility(db);
    cleanup = new PostgresqlScreenshotCleanup(db, { delete: deleteAsset }, new ScreenshotCleanupQueueService());
    productRepository = new PostgresqlProductRepository(db);
    screenshotRepository = new PostgresqlProductScreenshotRepository(db);
    const query = Object.assign(Object.create(ProductQueryResolver.prototype), {
      productRepository,
      getProductUseCase: new GetProduct(productRepository),
      getPublishedProductUseCase: new GetPublishedProduct(productRepository),
      getProductScreenshotsUseCase: new GetProductScreenshots(screenshotRepository),
    });
    const mutation = new ProductScreenshotOrderMutationResolver(new ReorderProductScreenshots(screenshotRepository));
    const media = Object.assign(Object.create(ProductMutationResolver.prototype), {
      getProductUseCase: new GetProduct(productRepository),
      addProductScreenshotUseCase: new AddProductScreenshot(screenshotRepository),
      updateProductScreenshotUseCase: new UpdateProductScreenshot(screenshotRepository),
    });
    const replacement = new ProductScreenshotImageReplacementResolver(
      new ReplaceProductScreenshotImage(screenshotRepository, createCloudinaryScreenshotImages('fixture', 'local'))
    );
    const text = new ScreenshotVisibleTextResolver(new ManageScreenshotVisibleText(screenshotRepository));
    const visualScreenshot = Object.assign(Object.create(VisualScreenshotQueryResolver.prototype), {
      getVisualScreenshotByIdUseCase: new GetVisualScreenshotById(screenshotRepository),
      getVisualScreenshotsUseCase: new GetVisualScreenshots(screenshotRepository),
    });
    visualFlowById = new GetVisualFlowById(new PostgresqlProductFlowRepository(db));
    const visualFlow = Object.assign(Object.create(VisualFlowQueryResolver.prototype), {
      getVisualFlowByIdUseCase: visualFlowById,
    });
    const resolverInstances = new Map<unknown, object>([
      [ProductQueryResolver, query],
      [ProductMutationResolver, media],
      [ProductScreenshotOrderMutationResolver, mutation],
      [ProductScreenshotImageReplacementResolver, replacement],
      [ScreenshotFieldResolver, new ScreenshotFieldResolver(screenshotRepository)],
      [ScreenshotVisibleTextResolver, text],
      [VisualScreenshotQueryResolver, visualScreenshot],
      [VisualFlowQueryResolver, visualFlow],
    ]);
    server = createServer({
      options: {
        resolvers: [
          ProductQueryResolver,
          ProductMutationResolver,
          ProductScreenshotOrderMutationResolver,
          ProductScreenshotImageReplacementResolver,
          ScreenshotFieldResolver,
          ScreenshotVisibleTextResolver,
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
    actor = 'fixture-admin',
    screenshotRegistrationId?: string,
    getRoles = async () => (admin ? [AuthRole.Admin] : ['user'])
  ) {
    const { body } = await server.executeOperation(
      { query, variables },
      {
        contextValue: {
          getRoles,
          getUserIdOrThrow: async () => actor,
          screenshotRegistrationId,
        },
      }
    );
    if (body.kind !== 'single') throw new Error('Expected single GraphQL result');
    return body.singleResult;
  }

  it('returns the nearest earlier published search rows in latest-first order', async () => {
    const screenshotId = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G${String(n).padStart(4, '0')}`;
    const ids = Array.from({ length: 6 }, (_, index) => screenshotId((index + 1) * 2));
    await sql`insert into products (id, slug, name, summary, description, logo_url, published_at)
      values ('draft-order', 'draft-order', 'Draft', '', '', '', null)`;
    for (const [index, id] of ids.entries()) {
      const product = index === 3 ? 'draft-order' : index % 2 === 0 ? 'gallery' : 'other';
      const platform = index === 4 ? 'WEB' : 'IOS';
      await sql`insert into product_screenshots (id, product_id, image_url, image_alt, title, platform, priority)
        values (${id}, ${product}, '/fixture.png', 'checkout', 'Return fixture', ${platform}, 0)`;
    }
    await sql`insert into product_screenshots (id, product_id, image_url, image_alt, title, platform, priority)
      values (${screenshotId(5)}, 'gallery', '', 'checkout', 'Return fixture', 'IOS', 0)`;
    const search = `
      query Search($after: String, $before: String, $sort: VisualSort, $productSlug: String, $displayable: Boolean = true) {
        visualScreenshots(
          query: "Return fixture", platform: IOS, first: 2, after: $after, before: $before,
          sort: $sort, productSlug: $productSlug, displayableOnly: $displayable
        ) {
          totalCount
          edges { node { id } cursor }
          pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
        }
      }
    `;
    const first = await execute(search, {}, false);
    expect(first.errors).toBeUndefined();
    expect(first.data?.visualScreenshots).toMatchObject({
      totalCount: 4,
      edges: [{ node: { id: ids[5] } }, { node: { id: ids[2] } }],
      pageInfo: { hasNextPage: true, hasPreviousPage: false },
    });
    const forward = first.data?.visualScreenshots as { pageInfo: { endCursor: string } };
    const second = await execute(search, { after: forward.pageInfo.endCursor }, false);
    expect(second.errors).toBeUndefined();
    expect(second.data?.visualScreenshots).toMatchObject({
      totalCount: 4,
      edges: [{ node: { id: ids[1] } }, { node: { id: ids[0] } }],
    });
    const secondPage = second.data?.visualScreenshots as {
      pageInfo: { startCursor: string; endCursor: string };
    };
    const before = secondPage.pageInfo.endCursor;
    const backwards = await execute(search, { before }, false);
    expect(backwards.errors).toBeUndefined();
    expect(backwards.data?.visualScreenshots).toMatchObject({
      totalCount: 4,
      edges: [{ node: { id: ids[2] } }, { node: { id: ids[1] } }],
      pageInfo: { hasNextPage: true, hasPreviousPage: true },
    });
    const boundary = await execute(search, { before: secondPage.pageInfo.startCursor }, false);
    expect(boundary.errors).toBeUndefined();
    expect(boundary.data?.visualScreenshots).toMatchObject({
      edges: [{ node: { id: ids[5] } }, { node: { id: ids[2] } }],
      pageInfo: { hasNextPage: true, hasPreviousPage: false },
    });
    const noFollowing = await execute(search, { before, productSlug: 'other' }, false);
    expect(noFollowing.errors).toBeUndefined();
    expect(noFollowing.data?.visualScreenshots).toMatchObject({
      totalCount: 2,
      edges: [{ node: { id: ids[5] } }, { node: { id: ids[1] } }],
      pageInfo: { hasNextPage: false, hasPreviousPage: false },
    });
    const legacy = await execute(search, { displayable: false, after: forward.pageInfo.endCursor }, false);
    expect(legacy.errors).toBeUndefined();
    expect(legacy.data?.visualScreenshots).toMatchObject({
      totalCount: 5,
      edges: [{ node: { id: screenshotId(5) } }, { node: { id: ids[1] } }],
    });
    for (const variables of [{ before, after: before }, { before, sort: 'POPULAR' }, { before: 'malformed' }]) {
      expect((await execute(search, variables, false)).errors).toHaveLength(1);
    }
  });

  it('exposes capture metadata on admin and public reads and preserves omitted fields', async () => {
    const metadata = { capturedOn: '2024-02-29', appVersion: '3.8.1 beta', screenLocale: 'zh-yue-HK' };
    const captureFields = ['capturedOn', 'appVersion', 'screenLocale'] as const;
    const fields = captureFields.join(' ');
    const read = () => execute(`{ visualScreenshot(id: "a") { ${fields} } }`, {}, false);
    const write = (input: Record<string, unknown>, admin = true) =>
      execute(
        `mutation ($input: UpdateProductScreenshotInput!) { updateProductScreenshot(input: $input) { screenshot { ${fields} } } }`,
        { input: { id: 'a', imageAlt: 'A', expectedImageUrl: '/a.png', ...input } },
        admin
      );
    const empty = { capturedOn: null, appVersion: null, screenLocale: null };
    const originalEvidence = await evidence.assemble(productId);
    const readRevision = async () => {
      const [row] = await sql`select content_revision from products where id = ${productId}`;
      return BigInt(row.content_revision);
    };
    const originalRevision = await readRevision();
    expect((await read()).data).toEqual({ visualScreenshot: empty });
    expect((await write(metadata, false)).errors).toBeDefined();
    expect((await write({ ...metadata, expectedImageUrl: null })).errors?.[0]?.extensions.code).toBe(
      'product/invalid-args'
    );
    expect((await read()).data).toEqual({ visualScreenshot: empty });
    const saved: Record<(typeof captureFields)[number], string | null> = { ...empty };
    for (const [offset, field] of captureFields.entries()) {
      saved[field] = metadata[field];
      expect((await write({ [field]: metadata[field] })).data).toEqual({
        updateProductScreenshot: { screenshot: saved },
      });
      expect(await readRevision()).toBe(originalRevision + BigInt(offset + 1));
      expect(
        await sql`select kind from product_content_sync_intents where product_id = ${productId}
        order by source_revision`
      ).toEqual(Array.from({ length: offset + 1 }, () => ({ kind: 'search' })));
      expect(await evidence.assemble(productId)).toEqual(originalEvidence);
    }
    expect((await read()).data).toEqual({ visualScreenshot: metadata });
    const adminRead = await execute(
      `{ tempProductBySlug(slug: "gallery") { screenshots { id imageUrl captureImageUrl ${fields} } } }`
    );
    expect(adminRead.errors).toBeUndefined();
    expect(adminRead.data).toMatchObject({
      tempProductBySlug: {
        screenshots: expect.arrayContaining([{ id: 'a', imageUrl: '/a.png', captureImageUrl: '/a.png', ...metadata }]),
      },
    });
    await sql`insert into product_flows (id, product_id, title, platform, flow_type)
      values ('capture-flow', ${productId}, 'Checkout', 'WEB', 'CHECKOUT')`;
    await sql`insert into product_flow_steps (flow_id, screenshot_id, position)
      values ('capture-flow', 'a', 0), ('capture-flow', 'b', 1)`;
    const flowRead = await execute(
      `{ visualFlow(id: "capture-flow") {
        coverScreenshot { id ${fields} }
        steps { screenshot { id ${fields} } }
      } }`,
      {},
      false
    );
    expect(flowRead.errors).toBeUndefined();
    expect(flowRead.data).toEqual({
      visualFlow: {
        coverScreenshot: { id: 'a', ...metadata },
        steps: [{ screenshot: { id: 'a', ...metadata } }, { screenshot: { id: 'b', ...empty } }],
      },
    });
    const privateFieldRead = await execute(
      '{ visualFlow(id: "capture-flow") { coverScreenshot { imageUrl captureImageUrl } } }',
      {},
      false
    );
    expect(privateFieldRead.data).toEqual({
      visualFlow: { coverScreenshot: { imageUrl: '/a.png', captureImageUrl: null } },
    });
    expect(privateFieldRead.errors?.[0]?.path).toEqual(['visualFlow', 'coverScreenshot', 'captureImageUrl']);
    const revision = await readRevision();
    expect((await write({ expectedImageUrl: undefined })).data).toEqual({
      updateProductScreenshot: { screenshot: metadata },
    });
    expect(await readRevision()).toBe(revision);

    for (const invalid of [
      { capturedOn: '2023-02-29' },
      { capturedOn: '2024-02-29T00:00:00Z' },
      { appVersion: 'a'.repeat(101) },
      { screenLocale: 'en_US' },
      { screenLocale: 'de-DE-1901-1901' },
      { screenLocale: 'en-a-foo-a-bar' },
    ]) {
      const rejected = await write({ ...invalid, appVersion: invalid.appVersion ?? 'should not commit' });
      expect(rejected.errors?.[0]?.extensions.code).toBe('product/invalid-args');
      expect((await read()).data).toEqual({ visualScreenshot: metadata });
    }
    expect(await readRevision()).toBe(revision);
    expect((await write({ capturedOn: null, screenLocale: null })).data).toEqual({
      updateProductScreenshot: { screenshot: { ...empty, appVersion: metadata.appVersion } },
    });
    expect((await read()).data).toEqual({ visualScreenshot: { ...empty, appVersion: metadata.appVersion } });
  });

  it('preserves the stored alt when the update omits it', async () => {
    const write = (input: Record<string, unknown>) =>
      execute(
        `mutation ($input: UpdateProductScreenshotInput!) {
          updateProductScreenshot(input: $input) { screenshot { imageAlt appVersion } }
        }`,
        { input: { id: 'a', ...input } }
      );
    expect((await write({ imageAlt: 'Corrected alt' })).data).toEqual({
      updateProductScreenshot: { screenshot: { imageAlt: 'Corrected alt', appVersion: null } },
    });
    expect((await write({ expectedImageUrl: '/a.png', appVersion: '2.0' })).data).toEqual({
      updateProductScreenshot: { screenshot: { imageAlt: 'Corrected alt', appVersion: '2.0' } },
    });
    expect((await write({ appVersion: '2.0' })).errors?.[0]?.extensions.code).toBe('product/invalid-args');
    expect((await write({ expectedImageUrl: '/a.png', title: 'New title', platform: 'WEB' })).data).toEqual({
      updateProductScreenshot: { screenshot: { imageAlt: 'Corrected alt', appVersion: '2.0' } },
    });
    expect(
      (await write({ expectedImageUrl: '/a.png', appVersion: '2.0', imageAlt: null })).errors?.[0]?.extensions.code
    ).toBe('product/invalid-args');
    expect((await write({ expectedImageUrl: '/a.png', appVersion: null, imageAlt: 'New alt' })).data).toEqual({
      updateProductScreenshot: { screenshot: { imageAlt: 'New alt', appVersion: null } },
    });
  });

  it('바꾸지 않은 대체 텍스트를 함께 보내는 화면에서도 제목과 플랫폼을 저장한다', async () => {
    const saved = await execute(
      `mutation ($input: UpdateProductScreenshotInput!) {
        updateProductScreenshot(input: $input) { screenshot { imageAlt title platform } }
      }`,
      { input: { id: 'a', expectedImageUrl: '/a.png', imageAlt: 'a', title: '새 제목', platform: 'WEB' } }
    );
    expect(saved.errors).toBeUndefined();
    expect(saved.data).toEqual({
      updateProductScreenshot: { screenshot: { imageAlt: 'a', title: '새 제목', platform: 'WEB' } },
    });
  });

  it('reads all capture fields from one snapshot for each public screenshot', async () => {
    await sql`insert into product_screenshots (id, product_id, image_url, image_alt, priority)
      select 'batch-' || i, ${productId}, '/batch-' || i || '.png', 'Batch ' || i, i from generate_series(1, 31) i`;
    await sql`update product_screenshots set captured_on = '2024-02-29', app_version = '1.0', screen_locale = 'ko'
      where product_id = ${productId}`;
    const readCapture = screenshotRepository.findCaptureMetadataByScreenshotIds.bind(screenshotRepository);
    let resolveWrite!: () => void;
    const committed = new Promise<void>(resolve => {
      resolveWrite = resolve;
    });
    const readThenEdit = vi.spyOn(screenshotRepository, 'findCaptureMetadataByScreenshotIds');
    let isFirst = true;
    readThenEdit.mockImplementation(async (ids, scope) => {
      if (!isFirst) {
        await committed;
        return readCapture(ids, scope);
      }
      isFirst = false;
      try {
        const rows = await readCapture(ids, scope);
        await sql`update product_screenshots set captured_on = '2025-01-01', app_version = '2.0', screen_locale = 'fr-CA'
          where product_id = ${productId}`;
        return rows;
      } finally {
        resolveWrite();
      }
    });
    try {
      const result = await execute(
        '{ productBySlug(slug: "gallery") { screenshots { capturedOn appVersion screenLocale } } }',
        {},
        false
      );
      expect(result.errors).toBeUndefined();
      expect(result.data).toEqual({
        productBySlug: {
          screenshots: Array.from({ length: 34 }, () => ({
            capturedOn: '2024-02-29',
            appVersion: '1.0',
            screenLocale: 'ko',
          })),
        },
      });
      expect(readThenEdit).toHaveBeenCalledOnce();
    } finally {
      readThenEdit.mockRestore();
    }
  });

  it.each([
    { change: 'pause', admin: false },
    { change: 'pause', admin: true },
    { change: 'replace', admin: false },
  ] as const)(
    'does not read capture metadata saved after a public flow read and $change (admin=$admin)',
    async ({ change, admin }) => {
      await sql`insert into product_flows (id, product_id, title, platform, flow_type)
      values ('capture-flow', ${productId}, 'Checkout', 'WEB', 'CHECKOUT')`;
      await sql`insert into product_flow_steps (flow_id, screenshot_id, position) values ('capture-flow', 'a', 0)`;
      const readFlow = visualFlowById.execute.bind(visualFlowById);
      const readThenChange = vi.spyOn(visualFlowById, 'execute').mockImplementationOnce(async input => {
        const flow = await readFlow(input);
        await sql.begin(async tx => {
          if (change === 'pause') {
            await tx`update products set visibility_paused = true where id = ${productId}`;
          } else {
            await tx`update product_screenshots set image_url = '/replacement.png', image_revision = 2 where id = 'a'`;
          }
          await tx`update product_screenshots set app_version = 'new version' where id = 'a'`;
        });
        return flow;
      });
      try {
        const result = await execute(
          '{ visualFlow(id: "capture-flow") { coverScreenshot { id imageUrl appVersion } } }',
          {},
          admin
        );
        expect(result.errors).toBeUndefined();
        expect(result.data).toEqual({
          visualFlow: { coverScreenshot: { id: 'a', imageUrl: '/a.png', appVersion: null } },
        });
        if (change === 'replace') {
          expect((await execute('{ visualScreenshot(id: "a") { imageUrl appVersion } }', {}, false)).data).toEqual({
            visualScreenshot: { imageUrl: '/replacement.png', appVersion: 'new version' },
          });
        }
      } finally {
        readThenChange.mockRestore();
      }
    }
  );

  it('rechecks visibility for capture metadata loaded through public product relations', async () => {
    await sql`update product_screenshots set app_version = 'public version' where id = 'c'`;
    const unavailableRoles = async () => {
      throw new Error('fixture authentication service unavailable');
    };
    const withUnavailableRoles = (query: string) => execute(query, {}, false, undefined, undefined, unavailableRoles);
    expect(
      (await withUnavailableRoles('{ productBySlug(slug: "gallery") { coverScreenshot { appVersion } } }')).data
    ).toEqual({ productBySlug: { coverScreenshot: { appVersion: 'public version' } } });
    const findProduct = productRepository.findPublishedOneBySlug.bind(productRepository);
    const readThenPause = vi.spyOn(productRepository, 'findPublishedOneBySlug').mockImplementationOnce(async slug => {
      const product = await findProduct(slug);
      await sql.begin(async tx => {
        await tx`update products set visibility_paused = true where id = ${productId}`;
        await tx`update product_screenshots set app_version = 'private version' where product_id = ${productId}`;
      });
      return product;
    });
    try {
      const fields = 'id appVersion';
      const result = await withUnavailableRoles(
        `{ productBySlug(slug: "gallery") {
          coverScreenshot { ${fields} }
          previewScreenshots { ${fields} }
          screenshots { ${fields} }
        } }`
      );
      expect(result.errors).toBeUndefined();
      expect(result.data).toEqual({
        productBySlug: {
          coverScreenshot: { id: 'c', appVersion: null },
          previewScreenshots: ['c', 'b', 'a'].map(id => ({ id, appVersion: null })),
          screenshots: ['a', 'b', 'c'].map(id => ({ id, appVersion: null })),
        },
      });
      const adminRead = await execute('{ tempProductBySlug(slug: "gallery") { coverScreenshot { appVersion } } }');
      expect(adminRead.errors).toBeUndefined();
      expect(adminRead.data).toEqual({
        tempProductBySlug: { coverScreenshot: { appVersion: 'private version' } },
      });
    } finally {
      readThenPause.mockRestore();
    }
  });

  it('rolls back captured metadata and the product revision when sync registration fails after the write', async () => {
    await sql`update product_screenshots set captured_on = '2024-02-29', app_version = '1.2', screen_locale = 'ko'
      where id = 'a'`;
    const readRevision = () => sql`select content_revision from products where id = ${productId}`;
    const originalRevision = await readRevision();
    let intentRegistered = false;
    Container.set(ProductContentSyncRegistrarToken, {
      register: async (...args: Parameters<typeof registerProductContentSync>) => {
        await registerProductContentSync(...args);
        intentRegistered = true;
        throw new Error('simulated failure after intent registration');
      },
    });

    const result = await execute(
      `mutation ($input: UpdateProductScreenshotInput!) {
        updateProductScreenshot(input: $input) { screenshot { id capturedOn appVersion screenLocale } }
      }`,
      {
        input: {
          id: 'a',
          imageAlt: 'A',
          expectedImageUrl: '/a.png',
          capturedOn: null,
          appVersion: '2.0',
          screenLocale: 'fr-CA',
        },
      }
    );
    expect(intentRegistered).toBe(true);
    expect(result.errors?.[0]?.extensions.code).toBe('INTERNAL_SERVER_ERROR');
    const publicRead = await execute('{ visualScreenshot(id: "a") { capturedOn appVersion screenLocale } }', {}, false);
    expect(publicRead.errors).toBeUndefined();
    expect(publicRead.data).toEqual({
      visualScreenshot: { capturedOn: '2024-02-29', appVersion: '1.2', screenLocale: 'ko' },
    });
    expect(await readRevision()).toEqual(originalRevision);
    expect(await sql`select id from product_content_sync_intents where product_id = ${productId}`).toHaveLength(0);
  });

  it('filters recorded dates and language tags and counts only public one-filter relaxations', async () => {
    await sql`update product_screenshots set platform = 'ANDROID', screen_type = 'CHECKOUT', screen_locale = 'ko-KR' where product_id = 'gallery'`;
    await sql`update product_screenshots set captured_on = (now() at time zone 'UTC')::date where id = 'a'`;
    await sql`update product_screenshots set captured_on = '2000-01-01' where id = 'b'`;
    await sql`update product_screenshots set platform = 'IOS' where id = 'c'`;
    await sql`insert into product_screenshots (id, product_id, image_url, image_alt, platform, screen_type, captured_on, screen_locale)
      values ('korean-season', ${productId}, '/ko.png', 'Korean', 'ANDROID', 'CHECKOUT', (now() at time zone 'UTC')::date - 90, 'ko'),
             ('english-recent', ${productId}, '/en.png', 'English', 'ANDROID', 'CHECKOUT', (now() at time zone 'UTC')::date, 'en-US'),
             ('no-language', ${productId}, '/unknown.png', 'No language', 'ANDROID', 'CHECKOUT', (now() at time zone 'UTC')::date, null)`;
    await sql`insert into product_screenshot_ui_elements (id, screenshot_id, element)
      values ('english-bottom-sheet', 'english-recent', 'BOTTOM_SHEET')`;
    await sql`insert into products (id, slug, name, summary, description, logo_url, published_at)
      values ('hidden', 'hidden', 'Hidden', '', '', '', null)`;
    await sql`insert into product_screenshots (id, product_id, image_url, image_alt, platform, screen_type, captured_on, screen_locale)
      values ('hidden-screen', 'hidden', '/hidden.png', 'Hidden', 'ANDROID', 'CHECKOUT', (now() at time zone 'UTC')::date, 'ko')`;
    await sql`insert into product_screenshot_ui_elements (id, screenshot_id, element)
      values ('hidden-bottom-sheet', 'hidden-screen', 'BOTTOM_SHEET')`;

    const query = `query ($period: VisualCapturePeriod, $language: String, $elements: [VisualUiElement!]) {
      visualScreenshots(platform: ANDROID, screenType: CHECKOUT, capturePeriod: $period, screenLanguage: $language,
        uiElements: $elements, displayableOnly: true, includeRelaxations: true) {
        totalCount edges { node { id capturedOn } } relaxations { filter totalCount }
      }
    }`;
    const latest = await execute(query, { period: 'LAST_YEAR', language: 'KO' }, false);
    expect(latest.errors).toBeUndefined();
    expect(latest.data?.visualScreenshots).toEqual({
      totalCount: 2,
      edges: [
        { node: { id: 'korean-season', capturedOn: expect.any(String) } },
        { node: { id: 'a', capturedOn: expect.any(String) } },
      ],
      relaxations: [],
    });
    const month = await execute(query, { period: 'LAST_30_DAYS', language: 'ko' }, false);
    expect(month.errors).toBeUndefined();
    expect(month.data?.visualScreenshots).toMatchObject({
      totalCount: 1,
      edges: [{ node: { id: 'a' } }],
    });

    const empty = await execute(query, { period: 'LAST_YEAR', language: 'ko', elements: ['BOTTOM_SHEET'] }, false);
    expect(empty.errors).toBeUndefined();
    expect(empty.data?.visualScreenshots).toEqual({
      totalCount: 0,
      edges: [],
      relaxations: [
        { filter: 'UI_ELEMENTS', totalCount: 2 },
        { filter: 'SCREEN_LANGUAGE', totalCount: 1 },
      ],
    });

    const invalid = await execute(query, { language: 'en-a' }, false);
    expect(invalid.errors).toMatchObject([{ extensions: { code: 'product/invalid-args' } }]);

    const unknown = await execute(query, { period: 'UNKNOWN', language: 'ko' }, false);
    expect(unknown.errors).toBeUndefined();
    expect(unknown.data?.visualScreenshots).toMatchObject({
      totalCount: 0,
      relaxations: expect.arrayContaining([{ filter: 'PLATFORM', totalCount: 1 }]),
    });
    const unknownWithoutPlatform = await execute(
      '{ visualScreenshots(capturePeriod: UNKNOWN, screenLanguage: "ko") { edges { node { id capturedOn } } } }',
      {},
      false
    );
    expect(unknownWithoutPlatform.errors).toBeUndefined();
    expect(unknownWithoutPlatform.data?.visualScreenshots).toEqual({
      edges: [{ node: { id: 'c', capturedOn: null } }],
    });
  });

  it('한국 날짜가 UTC보다 하루 앞선 새벽에도 오늘 촬영한 화면을 최근 기간에 보여 준다', async () => {
    const captures = {
      tomorrow: '2024-03-03',
      today: '2024-03-02',
      'month-start': '2024-02-02',
      'before-month': '2024-02-01',
      'year-start': '2023-03-02',
      'before-year': '2023-03-01',
    };
    for (const [id, capturedOn] of Object.entries(captures)) {
      await sql`insert into product_screenshots (id, product_id, image_url, image_alt, captured_on)
        values (${id}, ${productId}, ${`/${id}.png`}, ${id}, ${capturedOn})`;
    }
    const capturedIn = async (period: string) => {
      const result = await execute(
        'query ($period: VisualCapturePeriod) { visualScreenshots(capturePeriod: $period) { edges { node { id } } } }',
        { period },
        false
      );
      expect(result.errors).toBeUndefined();
      const { edges } = result.data?.visualScreenshots as { edges: { node: { id: string } }[] };
      return edges.map(({ node }) => node.id).sort();
    };

    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2024-03-02T01:00:00+09:00') });
    try {
      expect(await capturedIn('LAST_30_DAYS')).toEqual(['month-start', 'today']);
      expect(await capturedIn('LAST_YEAR')).toEqual(['before-month', 'month-start', 'today', 'year-start']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('creates a screenshot with a calendar date and replays registrations from before capture metadata', async () => {
    const query = `mutation ($input: AddProductScreenshotInput!) {
      addProductScreenshot(slug: "gallery", input: $input) { screenshot { id capturedOn appVersion screenLocale } }
    }`;
    const requestId = '0db6d6fe-f321-4d44-8359-b1863b655490';
    const legacyFingerprint = '6ed54a4aa2c9a1b54c7fea2c1e44f2bc847aff80efa90bc22414c1319bfc6e58';
    await sql`insert into product_screenshot_registrations (product_id, request_id, screenshot_id, input_fingerprint)
      values (${productId}, ${requestId}, 'a', ${legacyFingerprint})`;
    const legacy = await execute(query, { input: { imageUrl: '/a.png', imageAlt: 'A' } }, true, undefined, requestId);
    expect(legacy.errors).toBeUndefined();
    expect(legacy.data).toEqual({
      addProductScreenshot: { screenshot: { id: 'a', capturedOn: null, appVersion: null, screenLocale: null } },
    });

    const metadata = { capturedOn: '2025-01-01', appVersion: 'Release 5', screenLocale: 'x-fixture' };
    const added = await execute(query, { input: { imageUrl: '/capture.png', imageAlt: 'Capture', ...metadata } });
    expect(added.errors).toBeUndefined();
    expect(added.data).toEqual({ addProductScreenshot: { screenshot: { id: expect.any(String), ...metadata } } });
    expect(
      await sql`select captured_on::text as day from product_screenshots where image_url = '/capture.png'`
    ).toEqual([{ day: metadata.capturedOn }]);
  });

  function reorder(
    orderedIds = reordered,
    expectedOrderIds = original,
    expectedCoverId: string | null = originalCover,
    admin = true
  ) {
    return execute(reorderMutation, { productId, orderedIds, expectedOrderIds, expectedCoverId }, admin);
  }

  const priorities = () => sql`select id, priority from product_screenshots order by id`;

  const editText = (visibleText: string | null | undefined, overrides: Record<string, unknown> = {}, admin = true) =>
    execute(
      textMutation,
      { input: { productId, id: 'a', expectedImageRevision: 1, expectedTextVersion: 0, visibleText, ...overrides } },
      admin
    );

  async function findText(query: string, overrides: Record<string, unknown> = {}) {
    const result = await execute(textSearch, { query, ...overrides }, false);
    expect(result.errors).toBeUndefined();
    return result.data?.visualScreenshots as {
      totalCount: number;
      edges: { node: { id: string } }[];
      pageInfo: { endCursor: string; hasNextPage: boolean };
    };
  }

  it('keeps text with its confirmed image, allows reconfirming and clearing it, and preserves alt', async () => {
    const phrase = '정기 결제 안내';
    const visibleText = `  ${phrase}\nRenewal <em>details</em> \\%_  `;
    const review = () => execute(textReview, { productId, id: 'a' });
    const read = () => execute(publicText, { id: 'a' }, false);
    expect((await review()).data?.adminScreenshotVisibleText).toMatchObject({
      visibleText: null,
      basedOnImageRevision: null,
      textVersion: 0,
    });
    expect((await editText(visibleText)).data?.updateScreenshotVisibleText).toEqual({
      id: 'a',
      imageAlt: 'A',
      imageRevision: 1,
      visibleText,
      basedOnImageRevision: 1,
      textVersion: 1,
    });
    expect((await read()).data).toEqual({ visualScreenshot: { imageAlt: 'A', visibleText } });
    expect((await findText(phrase)).edges).toEqual([{ node: { id: 'a' } }]);
    expect(await sql`select * from product_content_sync_intents`).toHaveLength(0);

    const replaced = await execute(replacementMutation, { input: replacementInput });
    expect(replaced.errors).toBeUndefined();
    expect((await editText(visibleText, { expectedTextVersion: 1 })).errors?.[0]?.extensions.code).toBe(
      'product-screenshot/image-changed'
    );
    expect((await review()).data?.adminScreenshotVisibleText).toMatchObject({
      visibleText,
      imageRevision: 2,
      basedOnImageRevision: 1,
      textVersion: 1,
    });
    expect((await read()).data).toEqual({ visualScreenshot: { imageAlt: 'New checkout', visibleText: null } });
    expect(await findText(phrase)).toMatchObject({ totalCount: 0, edges: [] });
    expect(await findText(phrase, { sort: 'POPULAR' })).toMatchObject({ totalCount: 0, edges: [] });

    const reconfirmed = await editText(visibleText, { expectedImageRevision: 2, expectedTextVersion: 1 });
    expect(reconfirmed.data?.updateScreenshotVisibleText).toMatchObject({
      visibleText,
      basedOnImageRevision: 2,
      textVersion: 2,
    });
    expect((await read()).data).toEqual({ visualScreenshot: { imageAlt: 'New checkout', visibleText } });
    expect((await findText(phrase)).totalCount).toBe(1);
    const cleared = await editText(null, { expectedImageRevision: 2, expectedTextVersion: 2 });
    expect(cleared.data?.updateScreenshotVisibleText).toMatchObject({
      visibleText: null,
      basedOnImageRevision: null,
      textVersion: 3,
    });
    expect((await read()).data).toEqual({ visualScreenshot: { imageAlt: 'New checkout', visibleText: null } });
    expect((await findText(phrase)).totalCount).toBe(0);
  });

  it('같은 의도의 실제 문구를 비교하고 정정·이미지 교체·비공개 전환을 반영한다', async () => {
    const intent = 'DELETE_CONFIRMATION';
    const first = '삭제하면 다시 열 수 없어요.';
    const second = '이 항목을 영구 제거할까요?';
    const also = '계속하려면 선택하세요.';
    const list = async (selected = intent) => {
      const result = await execute(writingExamplesQuery, { intent: selected }, false);
      expect(result.errors).toBeUndefined();
      const page = result.data?.visualWritingExamples as { nodes: unknown[] };
      return page.nodes;
    };
    expect(
      (
        await editText(`${first}\n${also}`, {
          writingExamples: [
            { intent, excerpt: first },
            { intent, excerpt: also },
          ],
        })
      ).errors
    ).toBeUndefined();
    expect(
      (await editText(second, { productId: 'other', id: 'x', writingExamples: [{ intent, excerpt: second }] })).errors
    ).toBeUndefined();
    expect(await list()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ excerpt: first, productName: 'Gallery', screenshotId: 'a', imageAlt: 'A' }),
        expect.objectContaining({ excerpt: second, productName: 'Other', screenshotId: 'x', imageAlt: 'X' }),
      ])
    );
    expect(await list('RETRY_AFTER_FAILURE')).toEqual([]);

    // An existing editor that only sends text keeps the still-valid excerpt.
    expect((await editText(`${also}\n다른 안내`, { expectedTextVersion: 1 })).errors).toBeUndefined();
    expect(await list()).toHaveLength(2);
    expect(await list()).not.toContainEqual(expect.objectContaining({ excerpt: first }));
    expect((await editText(`${first}\n${also}`, { expectedTextVersion: 2 })).errors).toBeUndefined();
    expect(await list()).not.toContainEqual(expect.objectContaining({ excerpt: first }));
    expect((await execute(replacementMutation, { input: replacementInput })).errors).toBeUndefined();
    expect(await list()).toEqual([expect.objectContaining({ excerpt: second })]);
    expect((await editText(also, { expectedImageRevision: 2, expectedTextVersion: 3 })).errors).toBeUndefined();
    expect(await list()).toEqual([expect.objectContaining({ excerpt: second })]);
    await sql`update products set visibility_paused = true where id = 'other'`;
    expect(await list()).toEqual([]);
    await sql`update products set visibility_paused = false, published_at = null where id = 'other'`;
    expect(await list()).toEqual([]);
    await sql`update products set published_at = now() where id = 'other'`;
    expect(await list()).toEqual([expect.objectContaining({ excerpt: second })]);
    await sql`delete from product_screenshots where id = 'x'`;
    expect(await list()).toEqual([]);
  });

  it('이전 API가 사라진 문구를 다시 적어도 발췌를 되살리지 않는다', async () => {
    const intent = 'DELETE_CONFIRMATION';
    const excerpt = '이 문서는 되돌릴 수 없어요.';
    const retained = '다시 한번 확인해 주세요.';
    const visibleText = `${excerpt}\n${retained}`;
    expect(
      (
        await editText(visibleText, {
          writingExamples: [
            { intent, excerpt },
            { intent, excerpt: retained },
          ],
        })
      ).errors
    ).toBeUndefined();

    // 등록된 사례 테이블을 모르는 이전 API의 문구 쓰기와 같은 SQL 계약이다.
    await sql`update product_screenshots set visible_text = ${retained}, text_version = 2 where id = 'a'`;
    await sql`update product_screenshots set visible_text = ${visibleText}, text_version = 3 where id = 'a'`;
    expect((await execute(writingExamplesQuery, { intent }, false)).data?.visualWritingExamples).toEqual({
      nodes: [expect.objectContaining({ excerpt: retained })],
      next: null,
    });
  });

  it('승인되지 않은 발췌와 이전 버전의 사례 저장을 거절한다', async () => {
    const intent = 'PERMISSION_RATIONALE';
    const excerpt = '사진을 첨부하려면 접근 권한이 필요해요.';
    const writingExamples = [{ intent, excerpt }];
    expect((await editText(excerpt, { writingExamples }, false)).errors).toBeDefined();
    expect((await editText(excerpt, { productId: 'other', writingExamples })).errors?.[0]?.extensions.code).toBe(
      'product-screenshot/not-found'
    );
    for (const invalid of [
      [{ intent, excerpt: `${excerpt}✓` }],
      [{ intent, excerpt: ' ' }],
      [{ intent, excerpt: '🙂'.repeat(301) }],
      [...writingExamples, ...writingExamples],
      Array.from({ length: 11 }, () => ({ intent, excerpt })),
    ]) {
      expect(
        (await editText(`${excerpt}\n${'🙂'.repeat(301)}`, { writingExamples: invalid })).errors?.[0]?.extensions.code
      ).toBe('product/invalid-args');
    }
    expect((await editText(excerpt)).errors).toBeUndefined();
    const outcomes = await Promise.all([
      editText(excerpt, { expectedTextVersion: 1, writingExamples }),
      editText(excerpt, { expectedTextVersion: 1, writingExamples: [{ intent: 'RETRY_AFTER_FAILURE', excerpt }] }),
    ]);
    expect(outcomes.filter(outcome => !outcome.errors)).toHaveLength(1);
    expect(outcomes.find(outcome => outcome.errors)?.errors?.[0]?.extensions.code).toBe(
      'product-screenshot/text-changed'
    );
    const snapshot = (await execute(textReview, { id: 'a', productId })).data?.adminScreenshotVisibleText;
    const winner = outcomes[0].errors ? 'RETRY_AFTER_FAILURE' : intent;
    expect(snapshot).toMatchObject({ textVersion: 2, writingExamples: [{ intent: winner, excerpt }] });
    expect((await editText(excerpt, { expectedTextVersion: 2, writingExamples: [] })).errors).toBeUndefined();
    expect((await execute(writingExamplesQuery, { intent: winner }, false)).data?.visualWritingExamples).toEqual({
      nodes: [],
      next: null,
    });
  });

  it('한 페이지를 넘는 사례도 누락과 중복 없이 탐색한다', async () => {
    const intent = 'RETRY_AFTER_FAILURE';
    const ids = Array.from({ length: 25 }, (_, i) => `01ARZ3NDEKTSV4RRFFQ69G${String(i).padStart(4, '0')}`);
    const rows = ids.map((id, i) => ({
      id,
      screenshot_id: original[Math.floor(i / 10)]!,
      image_revision: 1,
      intent,
      excerpt: `연결 오류 ${i + 1}: 다시 시도하세요.`,
    }));
    const visibleText = rows.map(row => row.excerpt).join('\n');
    await sql`update product_screenshots set visible_text = ${visibleText}, based_on_image_revision = 1, text_version = 1 where product_id = 'gallery'`;
    await sql`insert into screenshot_writing_examples ${sql(rows)}`;
    const first = await execute(writingExamplesQuery, { intent }, false);
    expect(first.errors).toBeUndefined();
    const page = first.data?.visualWritingExamples as { nodes: { id: string }[]; next: string };
    expect(page.nodes.map(node => node.id)).toEqual(ids.slice(0, 24));
    expect(page.next).toBe(ids[23]);
    const next = await execute(writingExamplesQuery, { intent, after: page.next }, false);
    expect(next.errors).toBeUndefined();
    expect(next.data?.visualWritingExamples).toEqual({ nodes: [expect.objectContaining({ id: ids[24] })], next: null });
    expect(
      (await execute(writingExamplesQuery, { intent, after: '잘못된 주소' }, false)).errors?.[0]?.extensions.code
    ).toBe('product/invalid-args');
  });

  it('uses literal search and the same public filters for count, latest cursors and popular pages', async () => {
    const first = '01JAAAAAAAAAAAAAAAAAAAAAAA';
    const second = '01JBBBBBBBBBBBBBBBBBBBBBBB';
    const phrase = '할인 50%_\\done';
    await sql`update products set visibility_paused = true where id = 'other'`;
    await sql`insert into product_screenshots (id, product_id, image_url, image_alt, platform)
      values (${first}, 'gallery', '/first.png', 'First', 'WEB'), (${second}, 'gallery', '/second.png', 'Second', 'WEB'),
        ('decoy', 'gallery', '/decoy.png', 'Decoy', 'WEB')`;
    const edits = await Promise.all([
      editText(phrase, { id: first }),
      editText(phrase, { id: second }),
      editText(phrase, { id: 'b' }),
      editText(phrase, { id: 'x', productId: 'other' }),
      editText('할인 50AB_\\done'),
      editText('할인 50%Z\\done', { id: 'decoy' }),
    ]);
    expect(edits.every(result => result.errors === undefined)).toBe(true);
    expect((await execute(publicText, { id: 'x' }, false)).data).toEqual({ visualScreenshot: null });
    expect((await findText(phrase)).totalCount).toBe(3);
    const latest = await findText(phrase, { platform: 'WEB' });
    expect(latest).toMatchObject({ totalCount: 2, edges: [{ node: { id: second } }], pageInfo: { hasNextPage: true } });
    expect(await findText(phrase, { platform: 'WEB', after: latest.pageInfo.endCursor })).toMatchObject({
      totalCount: 2,
      edges: [{ node: { id: first } }],
      pageInfo: { hasNextPage: false },
    });
    expect(await findText(phrase, { platform: 'WEB', sort: 'POPULAR', page: 2 })).toMatchObject({
      totalCount: 2,
      edges: [{ node: { id: first } }],
      pageInfo: { hasNextPage: false },
    });
  });

  it('requires an admin, the owning product and current text version before accepting an edit', async () => {
    expect((await execute(textReview, { productId, id: 'a' }, false)).errors).toBeDefined();
    expect((await editText('denied', {}, false)).errors).toBeDefined();
    expect((await execute(textReview, { productId: 'other', id: 'a' })).errors?.[0]?.extensions.code).toBe(
      'product-screenshot/not-found'
    );
    expect((await editText('wrong product', { productId: 'other' })).errors?.[0]?.extensions.code).toBe(
      'product-screenshot/not-found'
    );
    for (const invalid of [undefined, ' ']) {
      expect((await editText(invalid)).errors?.[0]?.extensions.code).toBe('product/invalid-args');
    }
    let pendingEdit: ReturnType<typeof editText> | undefined;
    await sql.begin(async tx => {
      const [owner] = await tx<{ pid: number }[]>`
        select pg_backend_pid() as pid from product_screenshots where id = 'a' for update
      `;
      await tx`update product_screenshots
        set visible_text = '결제 승인', based_on_image_revision = 1, text_version = 1
        where id = 'a'`;
      pendingEdit = editText('사용자 등록');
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
    expect((await pendingEdit)?.errors?.[0]?.extensions.code).toBe('product-screenshot/text-changed');
    expect((await execute(publicText, { id: 'a' }, false)).data).toEqual({
      visualScreenshot: { imageAlt: 'A', visibleText: '결제 승인' },
    });
  });

  it('stores 5,000 Unicode code points and leaves the saved text intact when the next edit exceeds the limit', async () => {
    const visibleText = '가😀'.repeat(2500);
    const saved = await editText(visibleText);
    expect(saved.errors).toBeUndefined();
    expect((await editText(`${visibleText}다`, { expectedTextVersion: 1 })).errors?.[0]?.extensions.code).toBe(
      'product/invalid-args'
    );
    expect((await execute(publicText, { id: 'a' }, false)).data).toEqual({
      visualScreenshot: { imageAlt: 'A', visibleText },
    });
  });

  it('updates public screenshot and both flow images without replacing their IDs, steps or account save', async () => {
    await sql`update product_screenshots set priority = 7, platform = 'WEB', title = 'Checkout',
      captured_on = '2024-02-29', app_version = '1.2', screen_locale = 'ko' where id = 'a'`;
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

    const staleCapture = await execute(
      `mutation ($input: UpdateProductScreenshotInput!) {
        updateProductScreenshot(input: $input) { screenshot { id } }
      }`,
      {
        input: { id: 'a', expectedImageUrl: '/a.png', capturedOn: '2024-02-29', appVersion: '1.2', screenLocale: 'ko' },
      }
    );
    expect(staleCapture.errors?.[0]?.extensions.code).toBe('product-screenshot/image-changed');

    const read = await execute(
      `{
      visualScreenshot(id: "a") { id imageUrl imageAlt capturedOn appVersion screenLocale }
      first: visualFlow(id: "checkout") { id steps { position caption screenshot { id imageUrl imageAlt } } }
      second: visualFlow(id: "sign-up") { id steps { position caption screenshot { id imageUrl imageAlt } } }
    }`,
      {},
      false
    );
    expect(read.errors).toBeUndefined();
    expect(read.data).toEqual({
      visualScreenshot: { ...saved, capturedOn: null, appVersion: null, screenLocale: null },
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
    await sql`insert into screenshot_cleanup_intents (id, screenshot_id, image_url, retry_after)
      values ('shared-old-asset', 'previously-deleted-screen', ${previous.replace('/v51/', '/')}, now() - interval '1 minute'),
             ('shared-new-asset', 'another-deleted-screen', ${replacementUrl.replace('/v51/', '/')}, now() - interval '1 minute'),
             ('unreferenced-asset', 'unrelated-deleted-screen', '/unreferenced.png', now() - interval '1 minute')`;
    await Promise.all([cleanup.execute('shared-old-asset'), cleanup.execute('shared-new-asset')]);
    expect(deleteAsset).not.toHaveBeenCalled();
    expect(
      await sql`select status from screenshot_cleanup_intents where id in ('shared-old-asset', 'shared-new-asset')`
    ).toEqual([{ status: 'completed' }, { status: 'completed' }]);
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
