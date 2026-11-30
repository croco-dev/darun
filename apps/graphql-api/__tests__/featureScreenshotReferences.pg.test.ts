import 'reflect-metadata';
import {
  PostgresqlProductDescriptionEvidenceAssembler,
  PostgresqlProductFeatureRepository,
  PostgresqlProductFeatureScreenshotRepository,
  PostgresqlProductRepository,
  PostgresqlProductScreenshotRepository,
} from '@darun/products-datasource';
import {
  DeleteProductScreenshot,
  GetProductFeature,
  GetProductFeatureScreenshots,
  GetProductFeatures,
  GetProduct,
  GetPublishedProduct,
  ReplaceProductFeatureScreenshotReferences,
  UpdateProductFeature,
} from '@darun/products-domain';
import {
  AdminFeatureScreenshotsResolver,
  FeatureMutationResolver,
  FeatureQueryResolver,
  ProductMutationResolver,
  ProductQueryResolver,
} from '@darun/products-feature/server';
import { PostgresqlTranslationJobRepository } from '@darun/translation-datasource';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import * as Sentry from '@sentry/node';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { Container } from 'typedi';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';
import { ProductContentSyncRegistrarToken } from '../../../libs/products/datasource/src/repositories/productContentSync';
import { registerProductContentSync } from '../src/adapters/PostgresqlProductContentSync';
import { PostgresqlTranslationSourceStore } from '../src/adapters/PostgresqlTranslationSourceStore';
import { createGraphQLDiagnostics } from '../src/app/graphqlDiagnostics';

const url = process.env['FEATURE_SCREENSHOT_REFS_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;
const editorQuery = `query($featureId: ID!) {
  adminFeatureScreenshotEditor(featureId: $featureId) {
    selectedScreenshotIds
    availableScreenshots { id imageAlt title platform screenType }
    legacyScreenshots { id imageAlt }
  }
}`;
const replaceMutation = `mutation($featureId: ID!, $screenshotIds: [ID!]!) {
  replaceFeatureScreenshotReferences(featureId: $featureId, screenshotIds: $screenshotIds)
}`;
const deleteMutation = `mutation($id: String!) { deleteProductScreenshot(id: $id) { success } }`;
const archiveMutation = `mutation($input: SetProductFeatureArchivedInput!) {
  setProductFeatureArchived(input: $input) { feature { id name summary archivedAt archiveNote revision } }
}`;

suite('feature screenshot references through Apollo and PostgreSQL', () => {
  let client: ReturnType<typeof postgres>;
  let server: ReturnType<typeof createServer>;

  beforeAll(async () => {
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_feature_screenshot_refs' || target.search) {
      throw new Error('Requires isolated local darun_feature_screenshot_refs database');
    }
    client = postgres(url!, {
      connect_timeout: 5,
      onnotice: () => {},
      connection: { application_name: 'feature-screenshot-refs-fixture' },
    });
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    Container.set(ProductContentSyncRegistrarToken, { register: registerProductContentSync });

    const repository = new PostgresqlProductFeatureScreenshotRepository(db);
    const featureRepository = new PostgresqlProductFeatureRepository(db);
    const productRepository = new PostgresqlProductRepository(db);
    const getProduct = new GetProduct(productRepository);
    const getFeature = new GetProductFeature(featureRepository);
    const editor = new AdminFeatureScreenshotsResolver(
      repository,
      new ReplaceProductFeatureScreenshotReferences(repository)
    );
    const feature = new FeatureQueryResolver(new GetProductFeatureScreenshots(repository), getFeature);
    const unused = undefined as never;
    const featureMutations = new FeatureMutationResolver(
      unused,
      getProduct,
      getFeature,
      new UpdateProductFeature(featureRepository)
    );
    const product = new ProductQueryResolver(
      unused,
      unused,
      unused,
      getProduct,
      new GetPublishedProduct(productRepository),
      unused,
      unused,
      unused,
      unused,
      new GetProductFeatures(featureRepository),
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      productRepository
    );
    const media = new ProductMutationResolver(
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
        resolvers: [
          AdminFeatureScreenshotsResolver,
          FeatureQueryResolver,
          FeatureMutationResolver,
          ProductQueryResolver,
          ProductMutationResolver,
        ],
        container: {
          get: target => {
            if (target === AdminFeatureScreenshotsResolver) return editor;
            if (target === FeatureQueryResolver) return feature;
            if (target === FeatureMutationResolver) return featureMutations;
            return target === ProductQueryResolver ? product : media;
          },
        },
        authChecker: createAuthChecker(),
      },
      config: { playground: false, plugins: [createGraphQLDiagnostics()] },
    });
    await server.start();
  }, 30_000);

  afterAll(async () => {
    await server?.stop();
    Container.remove(ProductContentSyncRegistrarToken);
    await client?.end({ timeout: 5 });
  });

  beforeEach(async () => {
    await client.begin(async fixture => {
      await fixture`truncate product_feature_screenshot_refs, product_feature_screenshots, product_features, products,
        product_screenshots, screenshot_cleanup_intents, translation_jobs, translations cascade`;
      await fixture`insert into products (id, slug, name, summary, logo_url, published_at, description)
        values ('product-a', 'product-a', 'Published', '', '', now(), 'Manual introduction about Browse'),
        ('product-b', 'product-b', 'Draft', '', '', null, null)`;
      await fixture`insert into product_features (id, product_id, name, emoji, summary) values
        ('feature-a', 'product-a', 'Browse', 'A', 'Browse description'), ('feature-b', 'product-a', 'Search', 'B', null),
        ('feature-draft', 'product-b', 'Draft feature', 'D', null)`;
      await fixture`insert into product_screenshots (id, product_id, image_url, image_alt, title, priority, platform, screen_type) values
        ('screen-a', 'product-a', 'https://example.test/browse.png', 'Browse screen', 'Browse', 7, 'WEB', 'LIST'),
        ('screen-b', 'product-a', 'https://example.test/search.png', 'Search screen', 'Search', 9, 'IOS', 'SEARCH'),
        ('screen-draft', 'product-b', 'https://example.test/draft.png', 'Draft screen', null, 0, null, null)`;
      await fixture`insert into product_feature_screenshots (id, feature_id, product_id, image_url, image_alt, priority) values
        ('legacy-low', 'feature-a', 'product-a', 'https://example.test/old-low.png', 'Legacy secondary', 2),
        ('legacy-high', 'feature-a', 'product-a', 'https://example.test/old-high.png', 'Legacy primary', 8)`;
    });
  });

  async function run(query: string, variables: Record<string, unknown>, admin = true) {
    const result = await server.executeOperation(
      { query, variables },
      {
        contextValue: { getRoles: async () => (admin ? [AuthRole.Admin] : []) },
      }
    );
    if (result.body.kind !== 'single') throw new Error('Expected one GraphQL response');
    return result.body.singleResult;
  }

  const replace = (featureId: string, screenshotIds: string[], admin?: boolean) =>
    run(replaceMutation, { featureId, screenshotIds }, admin);
  const editor = (featureId: string, admin?: boolean) => run(editorQuery, { featureId }, admin);
  const setArchived = (archived: boolean, expectedRevision: number, productId = 'product-a', admin = true) =>
    run(
      archiveMutation,
      { input: { featureId: 'feature-a', productId, archived, expectedRevision, note: '  Replaced  ' } },
      admin
    );
  const readPublic = () =>
    run(
      `query {
    first: feature(id: "feature-a") { screenshots { id imageAlt imageUrl } }
    second: feature(id: "feature-b") { screenshots { imageAlt } }
    draft: feature(id: "feature-draft") { screenshots { id } }
  }`,
      {},
      false
    );

  it('keeps legacy order and reads current source metadata in selected order', async () => {
    expect((await readPublic()).data).toMatchObject({
      first: {
        screenshots: [
          { id: 'legacy-high', imageAlt: 'Legacy primary' },
          { id: 'legacy-low', imageAlt: 'Legacy secondary' },
        ],
      },
    });
    expect((await replace('feature-a', ['screen-a', 'screen-b'])).data).toEqual({
      replaceFeatureScreenshotReferences: true,
    });
    expect((await editor('feature-a')).data).toMatchObject({
      adminFeatureScreenshotEditor: {
        availableScreenshots: [
          { id: 'screen-b', platform: 'IOS', screenType: 'SEARCH' },
          { id: 'screen-a', platform: 'WEB', screenType: 'LIST' },
        ],
        selectedScreenshotIds: ['screen-a', 'screen-b'],
        legacyScreenshots: [{ id: 'legacy-high' }, { id: 'legacy-low' }],
      },
    });
    await client`update product_screenshots set image_alt = 'Search updated', image_url = 'https://example.test/fresh.png'
      where id = 'screen-b'`;
    const read = await readPublic();
    expect(read.errors).toBeUndefined();
    expect(read.data).toMatchObject({
      first: {
        screenshots: [
          { imageAlt: 'Browse screen', imageUrl: 'https://example.test/browse.png' },
          { imageAlt: 'Search updated', imageUrl: 'https://example.test/fresh.png' },
          { id: 'legacy-high' },
          { id: 'legacy-low' },
        ],
      },
    });
  });

  it('limits archive changes and the archived feature list to the right product and role', async () => {
    expect((await setArchived(true, 0, 'product-a', false)).errors?.[0].extensions?.code).toBe('UNAUTHORIZED');
    expect((await setArchived(true, 0, 'product-b')).errors?.[0].extensions?.code).toBe('product-feature/not-found');
    const deniedList = await run('query { productBySlug(slug: "product-a") { adminFeatures { id } } }', {}, false);
    expect(deniedList.errors?.[0].extensions?.code).toBe('UNAUTHORIZED');
  });

  it('hides an archived feature from direct and nested public reads and keeps its admin record', async () => {
    expect((await replace('feature-a', ['screen-a'])).errors).toBeUndefined();
    expect((await setArchived(true, 0)).errors).toBeUndefined();
    const publicResult = await run(
      `query {
      feature(id: "feature-a") { id }
      productBySlug(slug: "product-a") { description features { id } }
    }`,
      {},
      false
    );
    expect(publicResult.errors).toBeUndefined();
    expect(publicResult.data).toEqual({
      feature: null,
      productBySlug: { description: 'Manual introduction about Browse', features: [{ id: 'feature-b' }] },
    });
    const adminResult = await run(
      `query {
      tempProductBySlug(slug: "product-a") { adminFeatures { id archiveNote archivedAt } }
      adminFeatureScreenshotEditor(featureId: "feature-a") { selectedScreenshotIds legacyScreenshots { id } }
    }`,
      {}
    );
    expect(adminResult.data).toEqual({
      tempProductBySlug: {
        adminFeatures: [
          { id: 'feature-a', archiveNote: 'Replaced', archivedAt: expect.any(String) },
          { id: 'feature-b', archiveNote: null, archivedAt: null },
        ],
      },
      adminFeatureScreenshotEditor: {
        selectedScreenshotIds: ['screen-a'],
        legacyScreenshots: [{ id: 'legacy-high' }, { id: 'legacy-low' }],
      },
    });
  });

  it('restores the original ID, description and images and preserves the archive revision', async () => {
    await client.begin(async fixture => {
      await fixture`update product_features set archived_at = now(), archive_note = 'Replaced', revision = 1, last_archive_revision = 1 where id = 'feature-a'`;
      await fixture`insert into product_feature_screenshot_refs (feature_id, product_screenshot_id, position) values ('feature-a', 'screen-a', 0)`;
    });
    expect((await setArchived(false, 1)).data).toEqual({
      setProductFeatureArchived: {
        feature: {
          id: 'feature-a',
          name: 'Browse',
          summary: 'Browse description',
          revision: 2,
          archivedAt: null,
          archiveNote: null,
        },
      },
    });
    const [visible, rows] = await Promise.all([
      readPublic(),
      client`select last_archive_revision from product_features where id = 'feature-a'`,
    ]);
    expect(rows).toEqual([{ last_archive_revision: 1 }]);
    expect(visible.data).toMatchObject({
      first: { screenshots: [{ id: 'feature-a:screen-a' }, { id: 'legacy-high' }, { id: 'legacy-low' }] },
    });
  });

  it.each([
    ['stale', { expectedRevision: 0, productId: 'product-a' }, 'product-feature/changed'],
    ['unversioned', {}, 'product-feature/changed'],
    ['foreign', { expectedRevision: 2, productId: 'product-b' }, 'product-feature/not-found'],
  ] as const)('rejects a %s edit to a restored feature', async (_case, input, code) => {
    await client`update product_features set revision = 2, last_archive_revision = 1 where id = 'feature-a'`;
    const result = await run(
      'mutation($input: UpdateProductFeatureInput!) { updateProductFeature(id: "feature-a", input: $input) { feature { id } } }',
      { input: { ...input, name: 'Changed' } }
    );
    expect(result.errors?.[0].extensions?.code).toBe(code);
  });

  it('rejects a restore submitted from before the current archive revision', async () => {
    await client`update product_features set archived_at = now(), revision = 1, last_archive_revision = 1 where id = 'feature-a'`;
    expect((await setArchived(false, 0)).errors?.[0].extensions?.code).toBe('product-feature/changed');
  });

  it('registers one revision and intent of each kind for concurrent duplicate archiving', async () => {
    const [first, replay] = await Promise.all([setArchived(true, 0), setArchived(true, 0)]);
    expect(first.data).toMatchObject({ setProductFeatureArchived: { feature: { id: 'feature-a', revision: 1 } } });
    expect(replay.data).toEqual(first.data);
    const [revisions] = await client`select content_revision, last_archive_revision from products
      join product_features on products.id = product_features.product_id
      where products.id = 'product-a' and product_features.id = 'feature-a'`;
    expect(Number(revisions.content_revision)).toBe(1);
    expect(revisions.last_archive_revision).toBe(1);
    expect(await client`select kind from product_content_sync_intents order by kind`).toEqual([
      { kind: 'search' },
      { kind: 'translation' },
    ]);
  });

  it('invalidates existing evidence and removes the archived feature from fresh translation bundles', async () => {
    const db = drizzle(client);
    const assembler = new PostgresqlProductDescriptionEvidenceAssembler(db);
    const prior = await assembler.assemble('product-a');
    expect((await setArchived(true, 0)).errors).toBeUndefined();
    const [current, bundle] = await Promise.all([
      assembler.assemble('product-a'),
      new PostgresqlTranslationSourceStore(db).read({
        entityType: 'Product',
        entityId: 'product-a',
        fields: ['features'],
      }),
    ]);
    expect(current.evidenceHash).not.toBe(prior.evidenceHash);
    expect(current.legacyEvidenceHash).not.toBe(prior.legacyEvidenceHash);
    expect(current.baseDescriptionHash).toBe(prior.baseDescriptionHash);
    expect(bundle.values.map(row => row.entityId)).toEqual(['feature-b', 'feature-b']);
  });

  it.each([false, true])('supersedes a pre-archive standalone translation even if restored=%s', async restored => {
    const db = drizzle(client);
    const translation = new PostgresqlTranslationSourceStore(db);
    const jobs = new PostgresqlTranslationJobRepository(db);
    const request = { entityType: 'ProductFeature' as const, entityId: 'feature-a', fields: ['name'] };
    const [snapshot, job] = await Promise.all([translation.read(request), jobs.createJob(request)]);
    await jobs.claimJobLease({ jobId: job.id, leaseToken: 'attempt', leaseUntil: new Date(Date.now() + 60_000) });
    if (restored) {
      await client`update product_features set revision = 2, last_archive_revision = 1 where id = 'feature-a'`;
    } else {
      expect((await setArchived(true, 0)).errors).toBeUndefined();
      expect(await translation.read(request)).toMatchObject({ archived: true, values: [] });
    }
    expect(
      await translation.commit({
        jobId: job.id,
        leaseToken: 'attempt',
        snapshot,
        model: 'fixture',
        promptVersion: '1',
        rows: [
          {
            ...snapshot.values[0],
            locale: 'en',
            value: 'English browse',
            sourceHash: 'fixture',
            model: 'fixture',
            promptVersion: '1',
          },
        ],
      })
    ).toBe('superseded');
    expect(await client`select value from translations where entity_id = 'feature-a'`).toEqual([]);
    expect(await jobs.findJobById(job.id)).toMatchObject({ status: 'superseded' });
  });

  it('rolls back archive, revision, intent and job when translation intent registration fails', async () => {
    await client`alter table product_content_sync_intents add constraint fixture_failed_translation check (kind <> 'translation')`;
    try {
      expect((await setArchived(true, 0)).errors).toBeDefined();
      expect(await client`select revision, archived_at from product_features where id = 'feature-a'`).toEqual([
        { revision: 0, archived_at: null },
      ]);
      expect(
        Number((await client`select content_revision from products where id = 'product-a'`)[0].content_revision)
      ).toBe(0);
      expect(await client`select kind from product_content_sync_intents`).toEqual([]);
      expect(await client`select id from translation_jobs`).toEqual([]);
    } finally {
      await client`alter table product_content_sync_intents drop constraint fixture_failed_translation`;
    }
  });

  it('reorders an already-saved set and reads the new order without changing legacy priorities', async () => {
    expect((await replace('feature-a', ['screen-a', 'screen-b'])).errors).toBeUndefined();
    expect((await replace('feature-a', ['screen-b', 'screen-a'])).data).toEqual({
      replaceFeatureScreenshotReferences: true,
    });
    expect((await editor('feature-a')).data).toMatchObject({
      adminFeatureScreenshotEditor: { selectedScreenshotIds: ['screen-b', 'screen-a'] },
    });
    expect((await readPublic()).data).toMatchObject({
      first: {
        screenshots: [
          { imageAlt: 'Search screen' },
          { imageAlt: 'Browse screen' },
          { id: 'legacy-high' },
          { id: 'legacy-low' },
        ],
      },
    });
  });

  it('uses the current feature owner for legacy images when their product ID is stale', async () => {
    await client`update product_feature_screenshots set product_id = 'missing-product' where feature_id = 'feature-a'`;
    const repository = new PostgresqlProductFeatureScreenshotRepository(drizzle(client));
    const images = () => repository.findManyByFeatureId('feature-a');
    expect((await images()).map(image => image.id)).toEqual(['legacy-high', 'legacy-low']);

    await client`update products set visibility_paused = true where id = 'product-a'`;
    expect(await images()).toEqual([]);
    expect((await editor('feature-a')).data).toMatchObject({
      adminFeatureScreenshotEditor: { legacyScreenshots: [{ id: 'legacy-high' }, { id: 'legacy-low' }] },
    });
  });

  it('keeps public feature reads available when the optional Admin role lookup fails', async () => {
    await client`update products set visibility_paused = true where id = 'product-a'`;
    const result = await server.executeOperation(
      {
        query: `query {
          missing: feature(id: "missing-feature") { id }
          paused: feature(id: "feature-a") { id screenshots { id } }
          draft: feature(id: "feature-draft") { id screenshots { id } }
        }`,
      },
      {
        contextValue: {
          authToken: 'fixture-token',
          getRoles: async () => {
            throw new Error('fixture role lookup unavailable');
          },
        },
      }
    );
    if (result.body.kind !== 'single') throw new Error('Expected one GraphQL response');
    expect(result.body.singleResult.errors).toBeUndefined();
    expect(result.body.singleResult.data).toEqual({
      missing: null,
      paused: null,
      draft: { id: 'feature-draft', screenshots: [] },
    });
  });

  it('unlinks one feature while preserving other feature references, the source, and legacy images', async () => {
    expect((await replace('feature-a', ['screen-a', 'screen-b'])).errors).toBeUndefined();
    expect((await replace('feature-b', ['screen-b'])).errors).toBeUndefined();
    expect((await replace('feature-a', [])).errors).toBeUndefined();
    expect((await readPublic()).data).toMatchObject({
      first: { screenshots: [{ id: 'legacy-high' }, { id: 'legacy-low' }] },
      second: { screenshots: [{ imageAlt: 'Search screen' }] },
    });
    expect(await client`select id from product_screenshots where id = 'screen-a'`).toEqual([{ id: 'screen-a' }]);
  });

  it('limits draft references to admins until the product is published', async () => {
    expect((await replace('feature-draft', ['screen-draft'])).errors).toBeUndefined();
    expect((await editor('feature-draft')).data).toMatchObject({
      adminFeatureScreenshotEditor: { selectedScreenshotIds: ['screen-draft'] },
    });
    expect((await readPublic()).data).toMatchObject({ draft: { screenshots: [] } });
    await client`update products set published_at = now() where id = 'product-b'`;
    expect((await readPublic()).data).toMatchObject({
      draft: { screenshots: [{ id: 'feature-draft:screen-draft' }] },
    });
  });

  it('rejects unauthorized reads and writes without touching saved references', async () => {
    expect((await replace('feature-a', ['screen-a'])).errors).toBeUndefined();
    expect((await editor('feature-a', false)).errors?.[0].extensions?.code).toBe('UNAUTHORIZED');
    expect((await replace('feature-a', [], false)).errors?.[0].extensions?.code).toBe('UNAUTHORIZED');
    expect((await editor('feature-a')).data).toMatchObject({
      adminFeatureScreenshotEditor: { selectedScreenshotIds: ['screen-a'] },
    });
  });

  it('rejects duplicate, unknown, and other-product IDs and keeps the previous references', async () => {
    expect((await replace('feature-a', ['screen-a'])).errors).toBeUndefined();
    for (const ids of [
      ['screen-b', 'screen-b'],
      ['screen-b', 'screen-draft'],
      ['screen-b', 'missing'],
    ]) {
      expect((await replace('feature-a', ids)).errors?.[0].extensions?.code).toBe(
        'product-feature/invalid-screenshots'
      );
    }
    expect((await editor('feature-a')).data).toMatchObject({
      adminFeatureScreenshotEditor: { selectedScreenshotIds: ['screen-a'] },
    });
  });

  it('rolls back reference deletion when inserting the replacement fails', async () => {
    expect((await replace('feature-a', ['screen-a'])).errors).toBeUndefined();
    await client`alter table product_feature_screenshot_refs add constraint fixture_failed_insert check (product_screenshot_id <> 'screen-b')`;
    try {
      expect((await replace('feature-a', ['screen-b'])).errors?.[0].extensions?.code).toBe('INTERNAL_SERVER_ERROR');
    } finally {
      await client`alter table product_feature_screenshot_refs drop constraint fixture_failed_insert`;
    }
    expect((await editor('feature-a')).data).toMatchObject({
      adminFeatureScreenshotEditor: { selectedScreenshotIds: ['screen-a'] },
    });
  });

  it('names the referencing features at the delete boundary and leaves media cleanup untouched', async () => {
    await client`insert into product_feature_screenshot_refs (feature_id, product_screenshot_id, position)
      values ('feature-a', 'screen-b', 0), ('feature-b', 'screen-b', 0)`;
    const send = vi.fn(async () => ({}));
    Sentry.init({
      dsn: 'https://fixture@telemetry.invalid/1',
      defaultIntegrations: false,
      sendClientReports: false,
      skipOpenTelemetrySetup: true,
      transport: () => ({ send, flush: async () => true }),
    });
    try {
      const result = await run(deleteMutation, { id: 'screen-b' });
      expect(result.errors?.[0]).toMatchObject({
        message: '연결된 기능에서 화면을 먼저 해제해 주세요. 연결된 기능: Browse, Search',
        extensions: { code: 'product-screenshot/used-by-features' },
      });
      await Sentry.flush(1000);
      expect(send).not.toHaveBeenCalled();
    } finally {
      await Sentry.close(1000);
    }
    const [screenshots, cleanup, publicResult] = await Promise.all([
      client`select id from product_screenshots where id = 'screen-b'`,
      client`select screenshot_id from screenshot_cleanup_intents`,
      readPublic(),
    ]);
    expect(screenshots).toEqual([{ id: 'screen-b' }]);
    expect(cleanup).toEqual([]);
    expect(publicResult.data).toMatchObject({ second: { screenshots: [{ imageAlt: 'Search screen' }] } });
  });

  async function waitForProductLock(expected: number) {
    const deadline = Date.now() + 1500;
    do {
      const waiting = await client`select pid from pg_stat_activity
        where application_name = 'feature-screenshot-refs-fixture'
        and wait_event_type = 'Lock' and query like '%from "products"%for update%'`;
      if (waiting.length === expected) return;
      await new Promise<void>(resolve => setImmediate(resolve));
    } while (Date.now() < deadline);
    throw new Error(`Expected ${expected} writers waiting for the Product lock`);
  }

  it.each(['link', 'delete'] as const)(
    'serializes linking and deletion when %s reaches the Product lock first',
    async first => {
      const linkScreen = () => replace('feature-draft', ['screen-draft']);
      const deleteScreen = () => run(deleteMutation, { id: 'screen-draft' });
      let firstResult: ReturnType<typeof linkScreen> | undefined;
      let secondResult: ReturnType<typeof linkScreen> | undefined;
      try {
        await client.begin(async tx => {
          await tx`select id from products where id = 'product-b' for update`;
          firstResult = first === 'link' ? linkScreen() : deleteScreen();
          await waitForProductLock(1);
          secondResult = first === 'link' ? deleteScreen() : linkScreen();
          await waitForProductLock(2);
        });
      } finally {
        await Promise.allSettled([firstResult, secondResult]);
      }
      const [link, remove] =
        first === 'link' ? [await firstResult!, await secondResult!] : [await secondResult!, await firstResult!];
      const result = (await editor('feature-draft')).data;
      if (first === 'delete') {
        expect(link.errors?.[0].extensions?.code).toBe('product-feature/invalid-screenshots');
        expect(remove.data).toEqual({ deleteProductScreenshot: { success: true } });
        expect(result).toMatchObject({
          adminFeatureScreenshotEditor: { selectedScreenshotIds: [], availableScreenshots: [] },
        });
      } else {
        expect(link.data).toEqual({ replaceFeatureScreenshotReferences: true });
        expect(remove.errors?.[0].extensions?.code).toBe('product-screenshot/used-by-features');
        expect(result).toMatchObject({ adminFeatureScreenshotEditor: { selectedScreenshotIds: ['screen-draft'] } });
      }
    }
  );
});
