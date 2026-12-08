import 'reflect-metadata';
import { PostgresqlProductFeatureComparison, PostgresqlProductRepository } from '@darun/products-datasource';
import { GetProduct, GetPublishedProduct, ManageComparisonCriteria } from '@darun/products-domain';
import { ProductFeatureComparisonResolver, ProductQueryResolver } from '@darun/products-feature/server';
import { PostgresqlAlternativeProductRepository } from '@darun/recommendation-datasource';
import { GetAlternativeProducts } from '@darun/recommendation-domain';
import type { TranslationService } from '@darun/translation-domain';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { AutoRecommender } from '../../../libs/recommendation/domain/src/services/AutoRecommender';
import { createGraphQLDiagnostics } from '../src/app/graphqlDiagnostics';

const url = process.env['FEATURE_COMPARISON_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;
const criterionText = {
  labelKo: '버전 기록',
  labelEn: 'Version history',
  definitionKo: '이전 문서 상태 확인',
  definitionEn: 'Access to previous document states',
};
const createCriterion = `mutation($input: ComparisonCriterionTextInput!) {
  adminCreateComparisonCriterion(input: $input) { id version labelKo }
}`;
const updateCriterion = `mutation($id: ID!, $version: Int!, $input: ComparisonCriterionTextInput!) {
  adminUpdateComparisonCriterion(id: $id, expectedVersion: $version, input: $input) { id version labelKo }
}`;
const setLink = `mutation($input: SetFeatureComparisonLinkInput!) {
  adminSetFeatureComparisonLink(input: $input) { criterionId version }
}`;
const readLink = `query {
  adminFeatureComparisonLink(productId: "product-a", featureId: "feature-a") { criterionId version }
}`;
const comparison = `query($locale: String!) {
  a: productBySlug(slug: "product-a", locale: $locale) {
    description
    featureComparison { criterionId label definition features { id name summary } }
  }
  b: productBySlug(slug: "product-b", locale: $locale) {
    featureComparison { criterionId label definition features { id name summary } }
  }
}`;

suite('admin feature comparison through Apollo and PostgreSQL', () => {
  let client: ReturnType<typeof postgres>;
  let server: ReturnType<typeof createServer>;

  beforeAll(async () => {
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_feature_comparison' || target.search) {
      throw new Error('Requires isolated local darun_feature_comparison database');
    }
    client = postgres(url!, { connect_timeout: 5, onnotice: () => {} });
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });

    const store = new PostgresqlProductFeatureComparison(db);
    const repository = new PostgresqlProductRepository(db);
    const translations = {
      getTranslations: async ({ entityType, locale, entries }) => {
        const translated = new Map<string, string>();
        if (entityType !== 'ProductFeature' || locale !== 'en') return translated;
        for (const { entityId, field, koreanValue } of entries) {
          if (entityId !== 'feature-a') continue;
          if (field === 'name' && koreanValue === '활동 로그') translated.set('feature-a:name', 'Activity log');
          if (field === 'summary' && koreanValue === '작업자별 변경 기록')
            translated.set('feature-a:summary', 'Named edits');
        }
        return translated;
      },
    } satisfies Pick<TranslationService, 'getTranslations'>;
    const translator = translations as TranslationService;
    const recommender = new AutoRecommender(repository, {
      findOneByProductId: async () => {
        throw new Error('Fixture automatic tag lookup failed');
      },
      findByProductIds: async () => [],
    });
    const alternatives = new GetAlternativeProducts(
      new PostgresqlAlternativeProductRepository(db),
      repository,
      recommender
    );
    const comparisonResolver = new ProductFeatureComparisonResolver(
      store,
      new ManageComparisonCriteria(store),
      translator,
      alternatives
    );
    const unused = undefined as never;
    const product = new ProductQueryResolver(
      unused,
      unused,
      unused,
      new GetProduct(repository),
      new GetPublishedProduct(repository),
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      alternatives,
      unused,
      unused,
      translator,
      unused,
      repository
    );

    server = createServer({
      options: {
        resolvers: [ProductQueryResolver, ProductFeatureComparisonResolver],
        container: { get: target => (target === ProductQueryResolver ? product : comparisonResolver) },
        authChecker: createAuthChecker(),
      },
      config: { playground: false, plugins: [createGraphQLDiagnostics()] },
    });
    await server.start();
  }, 30_000);

  afterAll(async () => {
    await server?.stop();
    await client?.end({ timeout: 5 });
  });

  beforeEach(async () => {
    await client.begin(async fixture => {
      await fixture`truncate product_comparison_criteria, product_feature_comparison_links, product_feature_screenshots,
        product_features, products, alternative_products, product_content_sync_intents, translation_jobs cascade`;
      await fixture`insert into products (id, slug, name, summary, logo_url, published_at, description)
        values ('product-a', 'product-a', 'Editor', '', '', now(), 'Original introduction'),
        ('product-b', 'product-b', 'Workspace', '', '', now(), null)`;
      await fixture`insert into product_features (id, product_id, name, emoji, summary) values
        ('feature-a', 'product-a', '활동 로그', 'A', '작업자별 변경 기록'),
        ('feature-aa', 'product-a', '이전 문서 복원', 'R', null),
        ('feature-b', 'product-b', '스냅샷', 'B', '매일 문서 상태를 저장')`;
      await fixture`insert into product_feature_screenshots (id, feature_id, product_id, image_url, image_alt, priority)
        values ('screenshot-a', 'feature-a', 'product-a', 'https://example.test/image.png', 'Feature image', 0)`;
    });
  });

  async function run(query: string, variables: Record<string, unknown> = {}, admin = true) {
    const result = await server.executeOperation(
      { query, variables },
      { contextValue: { getRoles: async () => (admin ? [AuthRole.Admin] : []) } }
    );
    if (result.body.kind !== 'single') throw new Error('Expected one GraphQL response');
    return result.body.singleResult;
  }

  it('discovers public products by explicitly mapped active features, with pagination by product', async () => {
    const created = await run(createCriterion, { input: criterionText });
    const criterion = (created.data?.['adminCreateComparisonCriterion'] as { id: string }).id;
    await client`insert into product_comparison_criteria (id, label_ko, label_en, definition_ko, definition_en)
      values ('private-only', '비공개', 'Private only', '비공개 기준', 'Private criterion'),
      ('archived-only', '보관', 'Archived', '보관 기준', 'Archived criterion'),
      ('empty', '미연결', 'Unmapped', '미연결 기준', 'Unmapped criterion'),
      ('export', '내보내기', 'Export', '파일로 내려받기', 'Download as a file')`;
    await client`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused)
      values ('draft', 'draft', 'Draft', '', '', null, false),
      ('paused', 'paused', 'Paused', '', '', now(), true),
      ('unmapped', 'unmapped', 'Unmapped', '', '', now(), false)`;
    await client`insert into product_features (id, product_id, name, emoji, archived_at) values
      ('draft-feature', 'draft', '활동 로그', 'A', null),
      ('paused-feature', 'paused', '활동 로그', 'A', null),
      ('unmapped-feature', 'unmapped', '활동 로그', 'A', null),
      ('export-feature', 'product-a', 'PDF 다운로드', 'P', null),
      ('archived-feature', 'product-a', '보관된 기능', 'A', now()),
      ('other-archived', 'product-b', '보관된 기능', 'A', now()),
      ('private-feature', 'draft', '활동 로그', 'A', null)`;
    await client`insert into product_feature_comparison_links (feature_id, criterion_id, version) values
      ('feature-a', ${criterion}, 1), ('feature-aa', ${criterion}, 1), ('feature-b', ${criterion}, 1),
      ('draft-feature', ${criterion}, 1), ('paused-feature', ${criterion}, 1), ('archived-feature', ${criterion}, 1),
      ('other-archived', 'archived-only', 1), ('private-feature', 'private-only', 1),
      ('export-feature', 'export', 1)`;

    const query = `query($criterion: ID!, $after: ID, $locale: String!) {
      publicFeatureCriteria { id labelKo labelEn definitionKo definitionEn }
      productsByFeatureCriterion(criterionId: $criterion, first: 1, after: $after, locale: $locale) {
        products { id slug name features { id name summary } }
        nextAfter
      }
    }`;
    const first = await run(query, { criterion, locale: 'en' }, false);
    expect(first.errors).toBeUndefined();
    expect(first.data?.['publicFeatureCriteria']).toHaveLength(2);
    expect(first.data).toEqual({
      publicFeatureCriteria: expect.arrayContaining([
        { id: criterion, ...criterionText },
        {
          id: 'export',
          labelKo: '내보내기',
          labelEn: 'Export',
          definitionKo: '파일로 내려받기',
          definitionEn: 'Download as a file',
        },
      ]),
      productsByFeatureCriterion: {
        products: [
          {
            id: 'product-a',
            slug: 'product-a',
            name: 'Editor',
            features: [
              { id: 'feature-a', name: 'Activity log', summary: 'Named edits' },
              { id: 'feature-aa', name: '이전 문서 복원', summary: null },
            ],
          },
        ],
        nextAfter: 'product-a',
      },
    });
    const second = await run(query, { criterion, locale: 'ko', after: 'product-a' }, false);
    expect(second.errors).toBeUndefined();
    expect(second.data?.['productsByFeatureCriterion']).toEqual({
      products: [
        {
          id: 'product-b',
          slug: 'product-b',
          name: 'Workspace',
          features: [{ id: 'feature-b', name: '스냅샷', summary: '매일 문서 상태를 저장' }],
        },
      ],
      nextAfter: null,
    });
    const hidden = await run(query, { criterion: 'private-only', locale: 'ko' }, false);
    expect(hidden.errors).toBeUndefined();
    expect(hidden.data?.['productsByFeatureCriterion']).toEqual({ products: [], nextAfter: null });
    await client`update products set visibility_paused = true where id in ('product-a', 'product-b')`;
    const paused = await run(query, { criterion, locale: 'ko' }, false);
    expect(paused.errors).toBeUndefined();
    expect(paused.data).toEqual({
      publicFeatureCriteria: [],
      productsByFeatureCriterion: { products: [], nextAfter: null },
    });
  });

  it('returns a scoped client error for an unsupported discovery page', async () => {
    const result = await run(
      'query { productsByFeatureCriterion(criterionId: "history", first: 51) { nextAfter } }',
      {},
      false
    );
    expect(result.errors?.map(error => error.extensions?.code)).toEqual(['product-comparison/invalid-discovery-args']);
  });

  it('returns only public manual alternatives with an active shared criterion', async () => {
    await client`insert into products (id, slug, name, summary, logo_url, published_at)
      values ('unrelated', 'unrelated', 'Different', '', '', now()),
      ('unpublished', 'unpublished', 'Unpublished', '', '', null),
      ('removed-feature', 'removed-feature', 'Retired feature', '', '', now()),
      ('unlisted', 'unlisted', 'Not a manual alternative', '', '', now())`;
    await client`insert into product_features (id, product_id, name, emoji) values
      ('unrelated-feature', 'unrelated', 'Export', 'E'),
      ('hidden-feature', 'unpublished', 'History', 'H'),
      ('removed-feature', 'removed-feature', 'History', 'H'),
      ('unlisted-feature', 'unlisted', 'History', 'H')`;
    await client`update product_features set archived_at = now() where id = 'removed-feature'`;
    await client`insert into alternative_products (id, product_id, alternative_product_id) values
      ('self', 'product-a', 'product-a'), ('valid', 'product-a', 'product-b'),
      ('other', 'product-a', 'unrelated'), ('hidden', 'product-a', 'unpublished'),
      ('removed', 'product-a', 'removed-feature')`;

    const shared = await addCriterion();
    const different = await addCriterion({
      labelKo: '내보내기',
      labelEn: 'Export',
      definitionKo: '파일 다운로드',
      definitionEn: 'Download a file',
    });
    await client`insert into product_feature_comparison_links (feature_id, criterion_id, version) values
      ('feature-a', ${shared}, 1), ('feature-aa', ${shared}, 1), ('feature-b', ${shared}, 1),
      ('unrelated-feature', ${different}, 1), ('hidden-feature', ${shared}, 1),
      ('removed-feature', ${shared}, 1), ('unlisted-feature', ${shared}, 1)`;

    const query = `{
      productBySlug(slug: "product-a") {
        comparableAlternativeIds
        alternativeDetails(manualOnly: true) { product { id slug name } }
      }
    }`;
    const mixed = await run(
      '{ productBySlug(slug: "product-a") { alternativeDetails { product { id } } } }',
      {},
      false
    );
    expect(mixed.errors?.[0]?.path).toEqual(['productBySlug', 'alternativeDetails']);
    const initial = await run(query, {}, false);
    expect(initial.errors).toBeUndefined();
    expect(initial.data).toMatchObject({
      productBySlug: {
        comparableAlternativeIds: ['product-b'],
        alternativeDetails: expect.arrayContaining([
          { product: { id: 'product-b', slug: 'product-b', name: 'Workspace' } },
        ]),
      },
    });

    await client`update products set visibility_paused = true where id = 'product-b'`;
    const refreshed = await run(query, {}, false);
    expect(refreshed.errors).toBeUndefined();
    expect(refreshed.data?.productBySlug).toMatchObject({ comparableAlternativeIds: [] });
    expect(refreshed.data?.productBySlug).not.toMatchObject({
      alternativeDetails: expect.arrayContaining([
        expect.objectContaining({ product: expect.objectContaining({ id: 'product-b' }) }),
      ]),
    });
  });

  async function addCriterion(input = criterionText) {
    const result = await run(createCriterion, { input });
    expect(result.errors).toBeUndefined();
    return (result.data?.adminCreateComparisonCriterion as { id: string }).id;
  }

  const link = (criterionId: string | null, overrides: Record<string, unknown> = {}, admin = true) =>
    run(
      setLink,
      {
        input: {
          productId: 'product-a',
          featureId: 'feature-a',
          expectedFeatureRevision: 0,
          expectedVersion: 0,
          criterionId,
          expectedCriterionVersion: criterionId ? 0 : null,
          ...overrides,
        },
      },
      admin
    );

  it('keeps the legacy response and groups current public features by criterion in both locales', async () => {
    expect((await run(comparison, { locale: 'ko' }, false)).data).toEqual({
      a: { description: 'Original introduction', featureComparison: [] },
      b: { featureComparison: [] },
    });

    const id = await addCriterion();
    for (const result of [
      await link(id),
      await link(id, { featureId: 'feature-aa' }),
      await link(id, { productId: 'product-b', featureId: 'feature-b' }),
    ]) {
      expect(result.errors).toBeUndefined();
    }
    expect((await run(comparison, { locale: 'ko' }, false)).data).toMatchObject({
      a: {
        featureComparison: [
          {
            criterionId: id,
            label: '버전 기록',
            definition: '이전 문서 상태 확인',
            features: [
              { name: '활동 로그', summary: '작업자별 변경 기록' },
              { name: '이전 문서 복원', summary: null },
            ],
          },
        ],
      },
      b: { featureComparison: [{ criterionId: id, features: [{ name: '스냅샷', summary: '매일 문서 상태를 저장' }] }] },
    });
    expect((await run(comparison, { locale: 'en' }, false)).data).toMatchObject({
      a: {
        featureComparison: [
          {
            label: 'Version history',
            definition: 'Access to previous document states',
            features: [{ name: 'Activity log', summary: 'Named edits' }, { name: '이전 문서 복원' }],
          },
        ],
      },
    });

    await client`update product_features set archived_at = now(), revision = 1 where id = 'feature-aa'`;
    await client`update products set visibility_paused = true where id = 'product-b'`;
    expect((await run(comparison, { locale: 'ko' }, false)).data).toMatchObject({
      a: { featureComparison: [{ features: [{ id: 'feature-a' }] }] },
      b: null,
    });
    const managed = 'query { tempProductBySlug(slug: "product-b") { id featureComparison { criterionId } } }';
    expect((await run(managed)).data).toEqual({
      tempProductBySlug: { id: 'product-b', featureComparison: [] },
    });
    await client`update products set visibility_paused = false, published_at = null where id = 'product-b'`;
    expect((await run(managed)).data).toEqual({
      tempProductBySlug: { id: 'product-b', featureComparison: [] },
    });
    expect(
      (await link(null, { featureId: 'feature-aa', expectedFeatureRevision: 1, expectedVersion: 1 })).errors?.[0]
        .extensions?.code
    ).toBe('product-feature/not-found');
    expect(
      await client`select criterion_id, version from product_feature_comparison_links where feature_id = 'feature-aa'`
    ).toEqual([{ criterion_id: id, version: 1 }]);
  });

  it('keeps product metadata when the optional comparison lookup is unavailable', async () => {
    await client`alter table product_feature_comparison_links rename to temporarily_unavailable_comparison_links`;
    try {
      const result = await run(comparison, { locale: 'ko' }, false);
      expect(result.errors).toBeUndefined();
      expect(result.data).toEqual({
        a: { description: 'Original introduction', featureComparison: null },
        b: { featureComparison: null },
      });
    } finally {
      await client`alter table temporarily_unavailable_comparison_links rename to product_feature_comparison_links`;
    }
  });

  it('checks role, ownership, current feature and criterion versions before recording a link', async () => {
    expect((await run(createCriterion, { input: criterionText }, false)).errors?.[0].extensions?.code).toBe(
      'UNAUTHORIZED'
    );
    expect((await run(readLink, {}, false)).errors?.[0].extensions?.code).toBe('UNAUTHORIZED');
    expect((await run('query { adminComparisonCriteria { id } }', {}, false)).errors?.[0].extensions?.code).toBe(
      'UNAUTHORIZED'
    );
    expect(
      (await run(createCriterion, { input: { ...criterionText, labelKo: ' ' } })).errors?.[0].extensions?.code
    ).toBe('product-comparison/invalid-criterion');

    const id = await addCriterion();
    expect((await link(id, {}, false)).errors?.[0].extensions?.code).toBe('UNAUTHORIZED');
    expect((await link(id, { criterionId: undefined })).errors?.[0].extensions?.code).toBe(
      'product-comparison/link-required'
    );
    expect((await link(id, { productId: 'product-b' })).errors?.[0].extensions?.code).toBe('product-feature/not-found');
    expect((await link('missing')).errors?.[0].extensions?.code).toBe('product-comparison/criterion-not-found');
    expect((await link(id, { expectedFeatureRevision: 1 })).errors?.[0].extensions?.code).toBe(
      'product-comparison/changed'
    );

    const input = { ...criterionText, labelKo: '문서 변경 기록' };
    expect((await run(updateCriterion, { id, version: 0, input })).data).toMatchObject({
      adminUpdateComparisonCriterion: { version: 1, labelKo: '문서 변경 기록' },
    });
    expect((await run(updateCriterion, { id, version: 0, input })).errors?.[0].extensions?.code).toBe(
      'product-comparison/changed'
    );
    expect((await link(id)).errors?.[0].extensions?.code).toBe('product-comparison/changed');
    expect((await run(readLink)).data).toEqual({ adminFeatureComparisonLink: { criterionId: null, version: 0 } });
  });

  it('commits one concurrent edit, preserves the version on clear and leaves source and intent records intact', async () => {
    const first = await addCriterion();
    const second = await addCriterion({ ...criterionText, labelKo: '감사 로그', labelEn: 'Audit log' });
    const results = await Promise.all([link(first), link(second)]);
    const winner = results.find(result => !result.errors);
    expect(winner?.data?.adminSetFeatureComparisonLink).toMatchObject({ version: 1 });
    expect(results.filter(result => result.errors?.[0].extensions?.code === 'product-comparison/changed')).toHaveLength(
      1
    );
    expect((await link(null, { expectedVersion: 1 })).data).toEqual({
      adminSetFeatureComparisonLink: { criterionId: null, version: 2 },
    });
    expect((await run(readLink)).data).toEqual({ adminFeatureComparisonLink: { criterionId: null, version: 2 } });
    expect((await link(first)).errors?.[0].extensions?.code).toBe('product-comparison/changed');
    expect((await run(comparison, { locale: 'ko' }, false)).data?.a).toEqual({
      description: 'Original introduction',
      featureComparison: [],
    });
    expect(await client`select name, summary, revision from product_features where id = 'feature-a'`).toEqual([
      { name: '활동 로그', summary: '작업자별 변경 기록', revision: 0 },
    ]);
    expect(await client`select id from product_feature_screenshots where feature_id = 'feature-a'`).toEqual([
      { id: 'screenshot-a' },
    ]);
    expect(await client`select content_revision::text as revision from products where id = 'product-a'`).toEqual([
      { revision: '0' },
    ]);
    expect(await client`select 1 from product_content_sync_intents`).toHaveLength(0);
    expect(await client`select 1 from translation_jobs`).toHaveLength(0);
  });
});
