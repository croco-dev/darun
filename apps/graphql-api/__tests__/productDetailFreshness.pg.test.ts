import 'reflect-metadata';
import { ApolloServer, HeaderMap } from '@apollo/server';
import {
  PostgresqlCategoryRepository,
  PostgresqlProductContentDraft,
  PostgresqlProductContentHistory,
  PostgresqlProductFeatureRepository,
  PostgresqlProductFeatureScreenshotRepository,
  PostgresqlProductDescriptionJobRepository,
  PostgresqlProductDescriptionApplyStore,
  PostgresqlProductDescriptionEvidenceAssembler,
  PostgresqlProductFlowRepository,
  PostgresqlProductLinkRepository,
  PostgresqlProductPublishReview,
  PostgresqlProductRepository,
  PostgresqlProductScreenshotRepository,
  PostgresqlProductUsageConditions,
} from '@darun/products-datasource';
import {
  AddProductLink,
  ApplyProductDescriptionCandidate,
  CreateProduct,
  EditProduct,
  GetAllProducts,
  GetCategories,
  GetCategoryBySlug,
  GetProduct,
  GetProductFeatures,
  GetProductLinks,
  GetPublishedProduct,
  GetPublishedProductsForSitemap,
  GetRankedProducts,
  GetRecentlyVotedProducts,
  GetRecentProducts,
  GetProductScreenshots,
  GetProductsByCategory,
  GetVisualScreenshots,
  ManageCategoryDictionary,
  PublishProduct,
  UpdateProductCategories,
  UpdateProductLink,
  UpdateProductScreenshot,
} from '@darun/products-domain';
import {
  AdminCategoryDictionaryResolver,
  AdminProductCategoriesResolver,
  CategoryQueryResolver,
  ProductMutationResolver,
  ProductQueryResolver,
  ScreenshotFieldResolver,
  VisualScreenshotQueryResolver,
} from '@darun/products-feature/server';
import { ProductDescriptionJobService } from '@darun/products-service';
import type { Drizzle } from '@darun/provider-database';
import { PostgresqlAlternativeProductRepository } from '@darun/recommendation-datasource';
import { SearchableProduct, SearchProduct } from '@darun/search-domain';
import { matchRegisteredName } from '@darun/search-domain/names';
import { PostgresqlTranslationRepository } from '@darun/translation-datasource';
import { TranslationService, computeSourceHash } from '@darun/translation-domain';
import { createAuthChecker } from '@darun/utils-apollo-server';
import { PostgresqlVoteRepository } from '@darun/voting-datasource';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import type * as GraphQL from 'graphql';
import postgres, { type Sql } from 'postgres';
import { buildSchemaSync } from 'type-graphql';
import { Container } from 'typedi';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import {
  AdminProductCategorySelectionOnProductDetailCategorySectionDocument,
  AdminProductPublishReviewOnProductPublishReviewDocument,
  EditProductOnEditProductInfoDocument,
  EditProductOnEditProductDescriptionDocument,
  TempProductBySlugOnEditProductDescriptionDocument,
  UpdateProductCategoriesOnProductDetailCategorySectionDocument,
  GetProductDescriptionJobsOnAdminDocument,
  type GetProductDescriptionJobsOnAdminQuery,
  PublishProductOnPublishProductButtonDocument,
} from '../../../libs/__generated__/graphql';
import * as productContentSync from '../../../libs/products/datasource/src/repositories/productContentSync';
import { ProductCoreMutationResolver } from '../../../libs/products/feature/src/ProductCoreMutationResolver';
import { ProductDescriptionQueryResolver } from '../../../libs/products/feature/src/ProductDescription.query.resolver';
import { SearchRanker } from '../../../libs/search/domain/src/services/SearchRanker';
import { formatServerError } from '../../../libs/shared/utils-apollo-server/src/libs/createServer/formatError';
import { PostgresqlProductTranslationObservation } from '../../../libs/translation/datasource/src/repositories/PostgresqlProductTranslationObservation';
import { registerProductContentSync } from '../src/adapters/PostgresqlProductContentSync';
import { PostgresqlRecentProductVotes } from '../src/adapters/PostgresqlRecentProductVotes';
import { AdminProductContentDraftResolver } from '../src/app/graphql/AdminProductContentDraft.resolver';
import { AdminProductContentHistoryResolver } from '../src/app/graphql/AdminProductContentHistory.resolver';
import { AdminProductPublishReviewFieldResolver } from '../src/app/graphql/AdminProductPublishReview.field.resolver';
import { AdminProductPublishReviewQueryResolver } from '../src/app/graphql/AdminProductPublishReview.query.resolver';
import { createGraphQLDescriptionPrecondition } from '../src/app/graphqlDescriptionPrecondition';
import { createGraphQLContext } from '../src/functions/context';

const { execute, graphql, print } = createRequire(`${process.cwd()}/package.json`)('graphql') as typeof GraphQL;
const { ProductContentSyncRegistrarToken } = productContentSync;

const url = process.env.PRODUCT_DETAIL_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const cases = [
  {
    table: 'product_links',
    parent: 'product_id',
    value: 'title',
    fields: {
      icon_url: '',
      link: 'https://example.com',
      display_link: 'example.com',
    },
    reader: (db: Drizzle) => {
      const repository = new PostgresqlProductLinkRepository(db);
      return (id: string) => repository.findManyByProductId(id);
    },
  },
  {
    table: 'product_features',
    parent: 'product_id',
    value: 'name',
    fields: { emoji: 'x', summary: 'feature summary' },
    reader: (db: Drizzle) => {
      const repository = new PostgresqlProductFeatureRepository(db);
      return (id: string) => repository.findManyByProductId(id);
    },
  },
  {
    table: 'product_screenshots',
    parent: 'product_id',
    value: 'image_alt',
    fields: { image_url: 'https://example.com/product.png' },
    reader: (db: Drizzle) => {
      const repository = new PostgresqlProductScreenshotRepository(db);
      return (id: string) => repository.findManyByProductIdSortByPriorityDesc(id);
    },
  },
  {
    table: 'product_feature_screenshots',
    parent: 'feature_id',
    value: 'image_alt',
    fields: {
      product_id: 'product-a',
      image_url: 'https://example.com/feature.png',
    },
    reader: (db: Drizzle) => {
      const repository = new PostgresqlProductFeatureScreenshotRepository(db);
      return (id: string) => repository.findManyByFeatureId(id);
    },
  },
  {
    table: 'alternative_products',
    parent: 'product_id',
    value: 'alternative_product_id',
    fields: {},
    reader: (db: Drizzle) => {
      const repository = new PostgresqlAlternativeProductRepository(db);
      return (id: string) => repository.findManyByProductId(id);
    },
  },
];

suite('상품 상세의 요청 간 최신성 (PRODUCT_DETAIL_TEST_DATABASE_URL 필요)', () => {
  let reader: Sql;
  let writer: Sql;
  let db: Drizzle;
  let selectCount = 0;
  let selectQueries: string[] = [];
  async function openFixtureConnection(
    options: Pick<postgres.Options<Record<string, never>>, 'prepare' | 'connect_timeout' | 'connection'>
  ) {
    const target = new URL(url!);
    const database = 'darun_detail_freshness';
    if (
      !['postgres:', 'postgresql:'].includes(target.protocol) ||
      !['localhost', '127.0.0.1'].includes(target.hostname) ||
      target.pathname !== `/${database}` ||
      target.search
    ) {
      throw new Error('Requires the isolated local darun_detail_freshness database without startup options');
    }
    const username = decodeURIComponent(target.username);
    const password = decodeURIComponent(target.password);
    if (!username || [username, password].some(value => /\p{Cc}/u.test(value))) {
      throw new Error('Product detail tests require an explicit database user and valid credentials');
    }
    const session = postgres({
      ...options,
      host: target.hostname,
      port: target.port ? Number(target.port) : 5432,
      database,
      username,
      password,
      max: 1,
      connection: { ...options.connection, search_path: 'public' },
    });
    try {
      const [current] = await session`select current_database() as name, current_schema() as schema`;
      if (current?.name !== database || current.schema !== 'public') {
        throw new Error('Product detail test fixture connected to the wrong database or schema');
      }
      return session;
    } catch (error) {
      await session.end({ timeout: 5 });
      throw error;
    }
  }

  beforeAll(async () => {
    writer = await openFixtureConnection({ connect_timeout: 5 });
    reader = await openFixtureConnection({ connect_timeout: 5 });
    await migrate(drizzle(writer), {
      migrationsFolder: resolve(__dirname, '../scripts/migrations'),
    });
    db = drizzle(reader, {
      logger: {
        logQuery: query => {
          if (/^[\s(]*select\b/i.test(query)) {
            selectCount++;
            selectQueries.push(query);
          }
        },
      },
    });
  }, 30000);
  beforeEach(() => {
    selectCount = 0;
    selectQueries = [];
  });
  afterAll(async () => {
    if (reader) await reader.end({ timeout: 5 });
    if (writer) await writer.end({ timeout: 5 });
  });

  function publishReviewFixture(slug: string, database = db, translationDb = database) {
    const repository = new PostgresqlProductRepository(database);
    const reviewQueryResolver = new AdminProductPublishReviewQueryResolver(
      new PostgresqlProductPublishReview(database)
    );
    const reviewFieldResolver = new AdminProductPublishReviewFieldResolver(
      new PostgresqlProductTranslationObservation(translationDb)
    );
    const mutationResolver = Object.assign(Object.create(ProductMutationResolver.prototype), {
      getProductUseCase: new GetProduct(repository),
      editProductUseCase: new EditProduct(repository),
      publishProductUseCase: new PublishProduct(repository),
    });
    const server = new ApolloServer({
      schema: buildSchemaSync({
        resolvers: [
          AdminProductPublishReviewQueryResolver,
          AdminProductPublishReviewFieldResolver,
          ProductMutationResolver,
        ],
        authChecker: createAuthChecker(),
        container: {
          get: resolver => {
            if (resolver === AdminProductPublishReviewQueryResolver) return reviewQueryResolver;
            if (resolver === AdminProductPublishReviewFieldResolver) return reviewFieldResolver;
            return mutationResolver;
          },
        },
      }),
      formatError: (formatted, error) => formatServerError(formatted, error, false),
    });
    const run = async (
      document: GraphQL.DocumentNode,
      variables: Record<string, unknown>,
      roles: string[] = ['admin']
    ) => {
      const result = await server.executeOperation(
        { query: print(document), variables },
        { contextValue: { getRoles: async () => roles, getUserIdOrThrow: async () => 'fixture-editor' } }
      );
      if (result.body.kind !== 'single') throw new Error('Expected a single GraphQL response');
      return result.body.singleResult;
    };
    const read = (roles?: string[]) => run(AdminProductPublishReviewOnProductPublishReviewDocument, { slug }, roles);
    const publish = (reviewToken?: unknown, roles?: string[]) =>
      run(PublishProductOnPublishProductButtonDocument, { input: { slug, reviewToken } }, roles);
    return { server, run, read, publish };
  }

  it('발행 검토가 저장 상태를 구분하고 검토 이후의 수정은 발행 전에 다시 확인하게 한다', async () => {
    const id = randomUUID().replaceAll('-', '').slice(0, 26);
    const slug = `publish-review-${id}`;
    const categoryId = `cat-${id.slice(4)}`;
    const otherId = `other-${id.slice(6)}`;
    const descriptionWithoutVisibleContent =
      '<h2></h2><p><style>p { color: red }</style><script>1+1</script></p><blockquote hidden><p>숨긴 본문</p></blockquote><iframe src="/fixture"></iframe><p>&#x2002;</p>';
    const translations = new PostgresqlTranslationRepository(db);
    const translationDb = drizzle(reader);
    const { server, run, read, publish } = publishReviewFixture(slug, db, translationDb);
    const effects = async () => ({
      intents: await writer`select kind from product_content_sync_intents where product_id = ${id} order by kind`,
      jobs: await writer`select status from translation_jobs where entity_id = ${id}`,
    });

    await server.start();
    try {
      await writer.begin(async tx => {
        await tx`insert into products (id, slug, name, summary, description, logo_url)
          values (${id}, ${slug}, '검토 서비스', '원문 요약', ${descriptionWithoutVisibleContent}, ''),
                 (${otherId}, ${otherId}, '다른 서비스', '', null, '')`;
        await tx`insert into categories (id, slug, label_ko, label_en)
          values (${categoryId}, ${categoryId}, '검토 분류', 'Review category')`;
        await tx`insert into product_screenshots (id, product_id, image_url, image_alt)
          values (${otherId}, ${otherId}, '/other.png', '다른 서비스 화면'),
                 (${id}, ${id}, ${' \t '}, '이미지 주소 없음')`;
        await tx`insert into product_links (id, product_id, title, icon_url, link, display_link)
          values (${id}, ${id}, '공식 사이트', '', 'https://example.com', 'example.com')`;
      });
      const nameHash = createHash('sha256').update('검토 서비스').digest('hex');
      await translations.upsertMany([
        {
          entityType: 'Product',
          entityId: id,
          locale: 'en',
          field: 'name',
          value: 'Review App',
          sourceHash: nameHash,
          model: 'fixture',
          promptVersion: 'fixture',
        },
        {
          entityType: 'Product',
          entityId: id,
          locale: 'en',
          field: 'summary',
          value: 'Old summary',
          sourceHash: createHash('sha256').update('다른 요약').digest('hex'),
          model: 'fixture',
          promptVersion: 'fixture',
        },
      ]);

      expect((await read([])).errors?.[0]?.extensions?.code).toBe('UNAUTHORIZED');
      const first = await read();
      expect(first.errors).toBeUndefined();
      expect(first.data?.adminProductPublishReview).toMatchObject({
        id,
        publishedAt: null,
        hasName: true,
        hasSummary: true,
        hasDescription: false,
        hasCategory: false,
        hasLogo: false,
        hasScreenshot: false,
        officialLinkStatus: 'UNCLASSIFIED',
        translation: {
          name: { status: 'CURRENT', sourceHash: nameHash },
          summary: { status: 'STALE', sourceHash: createHash('sha256').update('원문 요약').digest('hex') },
          description: {
            status: 'MISSING',
            sourceHash: `document:v1:${createHash('sha256').update(descriptionWithoutVisibleContent).digest('hex')}`,
          },
          latestJobFailed: false,
        },
      });
      expect(await effects()).toEqual({ intents: [], jobs: [] });

      const manualStatuses = async () => {
        const review = (await read()).data?.adminProductPublishReview as {
          translation: Record<'name' | 'summary' | 'description', { status: string }>;
        };
        return [review.translation.name.status, review.translation.summary.status];
      };
      const summaryHash = createHash('sha256').update('원문 요약').digest('hex');
      await writer`insert into translation_overrides (entity_type, entity_id, locale, field, source_hash, source_revision, value, revision)
        values ('Product', ${id}, 'en', 'summary', ${summaryHash}, 0, 'Written by an editor', 1)`;
      expect(await manualStatuses()).toEqual(['CURRENT', 'CURRENT']);
      await writer`update translation_overrides set source_revision = 1 where entity_id = ${id}`;
      expect(await manualStatuses()).toEqual(['CURRENT', 'STALE']);
      await writer`delete from translation_overrides where entity_id = ${id}`;

      const oldToken = (first.data?.adminProductPublishReview as { reviewToken: string }).reviewToken;
      expect((await publish(oldToken, [])).errors?.[0]?.extensions?.code).toBe('UNAUTHORIZED');
      const logoUrl = 'https://example.com/review.png';
      const edited = await run(EditProductOnEditProductInfoDocument, { slug, input: { logoUrl } });
      expect(edited.errors).toBeUndefined();
      expect(edited.data?.editProduct).toMatchObject({ product: { id, logoUrl } });
      const stale = await publish(oldToken);
      expect(stale.errors?.[0]?.extensions?.code).toBe('product/publish-review-changed');
      expect(await effects()).toEqual({ intents: [], jobs: [] });

      const failure = vi.spyOn(translationDb, 'transaction').mockRejectedValueOnce(new Error('fixture unavailable'));
      const partial = await read();
      failure.mockRestore();
      expect(partial.errors?.[0]?.path).toEqual(['adminProductPublishReview', 'translation']);
      expect(partial.data?.adminProductPublishReview).toMatchObject({
        hasLogo: true,
        translation: null,
      });
      const logoToken = (partial.data?.adminProductPublishReview as { reviewToken: string }).reviewToken;

      await new PostgresqlProductLinkRepository(db).updateById(id, id, link => {
        link.update({ role: 'official' });
        return link;
      });
      expect((await publish(logoToken)).errors?.[0]?.extensions?.code).toBe('product/publish-review-changed');
      const [draft] = await writer`select published_at from products where id = ${id}`;
      expect(draft.published_at).toBeNull();
      expect(await effects()).toEqual({ intents: [], jobs: [] });

      const description = '<p><img src="/fixture.png" alt=""></p>';
      await writer.begin(async tx => {
        await tx`update products set category_ids = ${JSON.stringify([categoryId])}::json,
          description = ${description}, content_revision = content_revision + 1 where id = ${id}`;
        await tx`update product_screenshots set image_url = '/review.png', image_alt = '검토 서비스 화면'
          where id = ${id}`;
        await tx`insert into translation_jobs (id, entity_type, entity_id, locale, status)
          values (${id}, 'Product', ${id}, 'en', 'failed')`;
      });
      const fresh = await read();
      expect(fresh.errors).toBeUndefined();
      expect(fresh.data?.adminProductPublishReview).toMatchObject({
        officialLinkStatus: 'READY',
        hasDescription: true,
        hasCategory: true,
        hasScreenshot: true,
        translation: {
          description: {
            status: 'MISSING',
            sourceHash: `document:v1:${createHash('sha256').update(description).digest('hex')}`,
          },
          latestJobFailed: true,
        },
      });
    } finally {
      await server.stop();
      await writer.begin(async tx => {
        await tx`delete from product_content_sync_intents where product_id = ${id}`;
        await tx`delete from translation_jobs where entity_id = ${id}`;
        await tx`delete from translations where entity_id = ${id}`;
        await tx`delete from product_links where product_id = ${id}`;
        await tx`delete from product_screenshots where product_id in (${id}, ${otherId})`;
        await tx`delete from products where id in (${id}, ${otherId})`;
        await tx`delete from categories where id = ${categoryId}`;
      });
    }
  });

  it('본문과 이미지가 비어 있어도 검토 후 한 번만 발행한다', async () => {
    const id = randomUUID().replaceAll('-', '').slice(0, 26);
    const { server, read, publish } = publishReviewFixture(id);
    await server.start();
    Container.set(ProductContentSyncRegistrarToken, { register: registerProductContentSync });
    try {
      await writer`insert into products (id, slug, name, summary, logo_url)
        values (${id}, ${id}, '검토 서비스', '요약', '')`;
      const review = await read();
      expect(review.errors).toBeUndefined();
      expect(review.data?.adminProductPublishReview).toMatchObject({
        hasDescription: false,
        hasLogo: false,
        hasScreenshot: false,
        officialLinkStatus: 'MISSING',
      });
      const token = (review.data?.adminProductPublishReview as { reviewToken: string }).reviewToken;
      const result = await publish(token);
      expect(result.errors).toBeUndefined();
      expect(result.data?.publishProduct).toEqual({ product: { id, publishedAt: expect.any(String) } });
      const retry = await publish(token);
      expect(retry.errors).toBeUndefined();
      expect(retry.data).toEqual(result.data);
      expect(
        await writer`select kind from product_content_sync_intents where product_id = ${id} order by kind`
      ).toEqual([{ kind: 'search' }, { kind: 'translation' }]);
      expect(await writer`select status from translation_jobs where entity_id = ${id}`).toEqual([
        { status: 'pending' },
      ]);
    } finally {
      await server.stop();
      Container.remove(ProductContentSyncRegistrarToken);
      await writer`delete from product_content_sync_intents where product_id = ${id}`;
      await writer`delete from translation_jobs where entity_id = ${id}`;
      await writer`delete from products where id = ${id}`;
    }
  });

  it('발행 검토 중 링크와 원문이 바뀌어도 같은 조회에는 이전 상태만 표시한다', async () => {
    const id = randomUUID().replaceAll('-', '').slice(0, 26);
    const connection = await openFixtureConnection({ prepare: false, connect_timeout: 5 });
    const database = drizzle(connection);
    const { server, run } = publishReviewFixture(id, database);
    const read = async () => {
      const result = await run(AdminProductPublishReviewOnProductPublishReviewDocument, { slug: id });
      expect(result.errors).toBeUndefined();
      const review = result.data?.adminProductPublishReview as {
        reviewToken: string;
        officialLinkStatus: string;
        hasSummary: boolean;
      };
      return {
        reviewToken: review.reviewToken,
        officialLinkStatus: review.officialLinkStatus,
        hasSummary: review.hasSummary,
      };
    };
    let pending: ReturnType<typeof read> | undefined;
    try {
      await server.start();
      const [{ pid }] = await connection`select pg_backend_pid() as pid`;
      await writer`insert into products (id, slug, name, summary, logo_url)
        values (${id}, ${id}, '검토 서비스', '', '')`;
      await writer`insert into product_links (id, product_id, title, icon_url, link, display_link)
        values (${id}, ${id}, '사이트', '', 'https://example.com', 'example.com')`;
      const before = await read();
      expect(before).toMatchObject({ hasSummary: false, officialLinkStatus: 'UNCLASSIFIED' });

      await writer.begin(async tx => {
        await tx`select id from products where id = ${id} for update`;
        await tx`lock table product_links in access exclusive mode`;
        pending = read();
        void pending.catch(() => undefined);
        await expect
          .poll(async () => {
            await tx`select pg_stat_clear_snapshot()`;
            const [waiting] = await tx`select wait_event, query from pg_stat_activity where pid = ${pid}`;
            return waiting?.wait_event === 'relation' && waiting.query.includes('product_links');
          })
          .toBe(true);
        await tx`update products set summary = '새 요약', content_revision = content_revision + 1 where id = ${id}`;
        await tx`update product_links set role = 'official', link = 'invalid-url' where id = ${id}`;
      });

      expect(await pending).toEqual(before);
      const after = await read();
      expect(after).toMatchObject({ hasSummary: true, officialLinkStatus: 'INVALID' });
      expect(after.reviewToken).not.toBe(before.reviewToken);
    } finally {
      await Promise.allSettled([pending]);
      await server.stop();
      await connection.end({ timeout: 5 });
      await writer`delete from product_links where product_id = ${id}`;
      await writer`delete from products where id = ${id}`;
    }
  });

  it('로고를 저장하기 전에 다른 연결에서 수정한 요약을 보존한다', async () => {
    const id = randomUUID().replaceAll('-', '').slice(0, 26);
    const [{ pid }] = await reader`select pg_backend_pid() as pid`;
    const edit = new EditProduct(new PostgresqlProductRepository(db));
    const summary = '다른 관리자가 저장한 요약';
    const logoUrl = 'https://example.com/updated.png';
    let logoEdit: ReturnType<typeof edit.execute> | undefined;

    await writer`insert into products (id, slug, name, summary, logo_url)
      values (${id}, ${id}, '검토 서비스', '기존 요약', '')`;
    try {
      await writer.begin(async tx => {
        await tx`update products set summary = ${summary}, content_revision = content_revision + 1 where id = ${id}`;
        logoEdit = edit.execute({ id, logoUrl });
        void logoEdit.catch(() => undefined);
        await expect
          .poll(async () => {
            await tx`select pg_stat_clear_snapshot()`;
            const [connection] = await tx`select wait_event_type from pg_stat_activity where pid = ${pid}`;
            return connection?.wait_event_type;
          })
          .toBe('Lock');
      });
      expect(await logoEdit).toMatchObject({ id, summary, logoUrl });
      const [saved] = await writer`select summary, logo_url from products where id = ${id}`;
      expect(saved).toEqual({ summary, logo_url: logoUrl });
    } finally {
      await Promise.allSettled([logoEdit]);
      await writer`delete from products where id = ${id}`;
    }
  });

  it('공개 디렉터리와 대표 태그 목록에서 중지·미발행 상품을 제외하고 페이지 경계를 유지한다', async () => {
    const categoryRepository = new PostgresqlCategoryRepository(db);
    const categoryResolver = new CategoryQueryResolver(
      new GetCategories(categoryRepository),
      new GetCategoryBySlug(categoryRepository)
    );
    const productRepository = new PostgresqlProductRepository(db);
    const productResolver = Object.assign(Object.create(ProductQueryResolver.prototype), { productRepository });
    const server = new ApolloServer({
      schema: buildSchemaSync({
        resolvers: [CategoryQueryResolver, ProductQueryResolver],
        authChecker: createAuthChecker(),
        container: { get: resolver => (resolver === CategoryQueryResolver ? categoryResolver : productResolver) },
      }),
      formatError: (formatted, error) => formatServerError(formatted, error, false),
    });
    const run = async (query: string, variables: Record<string, unknown> = {}) => {
      const result = await server.executeOperation(
        { query, variables },
        { contextValue: { getRoles: async () => [] } }
      );
      if (result.body.kind !== 'single') throw new Error('Expected a single GraphQL response');
      expect(result.body.singleResult.errors).toBeUndefined();
      return result.body.singleResult.data;
    };
    const tagQuery = `query($tagId: ID!, $after: String) {
      publicProductTag(id: $tagId) { id name }
      productsByTag(tagId: $tagId, first: 1, after: $after) {
        totalCount
        pageInfo { endCursor hasNextPage }
        edges { node { id } }
      }
    }`;
    const categoryIds = Array.from({ length: 12 }, (_, index) => `1123-cat-${String(index + 1).padStart(2, '0')}`);
    const publishedCategories = categoryIds.slice(0, 10);
    await server.start();
    vi.stubEnv('CURSOR_SIGNATURE_SECRET', 'public-tag-pagination-fixture-secret');
    try {
      await writer.begin(async tx => {
        await tx`insert into categories ${tx(
          categoryIds.map((id, index) => ({
            id,
            slug: id,
            label_ko: `분류 ${index + 1}`,
            label_en: `Category ${index + 1}`,
          }))
        )}`;
        await tx`insert into products (id, slug, name, summary, logo_url, category_ids, published_at, visibility_paused) values
          ('1123-product-2', '1123-public-2', 'Second', '', '', ${JSON.stringify(publishedCategories)}::json, now(), false),
          ('1123-product-1', '1123-public-1', 'First', '', '', '["1123-cat-01"]', now(), false),
          ('1123-product-draft', '1123-draft', 'Draft', '', '', '["1123-cat-11"]', null, false),
          ('1123-product-paused', '1123-paused', 'Paused', '', '', '["1123-cat-11"]', now(), true)`;
        await tx`insert into tags (id, name, type) values
          ('1123-representative', '1123 Representative', 'Simple'), ('1123-private', '1123 Private', 'Simple')`;
        await tx`insert into tags (id, name, type, canonical_tag_id) values
          ('1123-alias', '1123 Alias', 'Simple', '1123-representative')`;
        await tx`insert into product_tags (id, product_id, tag_id) values
          ('1123-link-2', '1123-product-2', '1123-representative'),
          ('1123-link-1', '1123-product-1', '1123-representative'),
          ('1123-link-draft', '1123-product-draft', '1123-representative'),
          ('1123-link-paused', '1123-product-paused', '1123-representative'),
          ('1123-link-private', '1123-product-draft', '1123-private')`;
      });
      const directory = await run(`{
        publicProductCategories { id labelKo labelEn }
        categoryBySlug(slug: "1123-cat-12") { id }
      }`);
      expect(directory?.publicProductCategories).toHaveLength(10);
      expect(directory?.publicProductCategories).toContainEqual({
        id: '1123-cat-10',
        labelKo: '분류 10',
        labelEn: 'Category 10',
      });
      expect(directory?.publicProductCategories).not.toContainEqual(expect.objectContaining({ id: '1123-cat-11' }));
      expect(directory?.categoryBySlug).toEqual({ id: '1123-cat-12' });

      const first = await run(tagQuery, { tagId: '1123-alias' });
      const firstPage = first?.productsByTag as { pageInfo: { endCursor: string } };
      expect(first).toMatchObject({
        publicProductTag: { id: '1123-representative', name: '1123 Representative' },
        productsByTag: {
          totalCount: 2,
          pageInfo: { hasNextPage: true },
          edges: [{ node: { id: '1123-product-2' } }],
        },
      });
      expect(firstPage.pageInfo.endCursor).toEqual(expect.any(String));
      expect(await run(tagQuery, { tagId: '1123-representative', after: firstPage.pageInfo.endCursor })).toMatchObject({
        publicProductTag: { id: '1123-representative', name: '1123 Representative' },
        productsByTag: {
          totalCount: 2,
          pageInfo: { hasNextPage: false },
          edges: [{ node: { id: '1123-product-1' } }],
        },
      });
      for (const tagId of ['1123-private', '1123-missing']) {
        expect(await run(tagQuery, { tagId })).toMatchObject({
          publicProductTag: null,
          productsByTag: { totalCount: 0, edges: [] },
        });
      }

      await writer`update products set visibility_paused = true where id = '1123-product-2'`;
      expect((await run('{ publicProductCategories { id } }'))?.publicProductCategories).toEqual([
        { id: '1123-cat-01' },
      ]);
      expect((await run(tagQuery, { tagId: '1123-alias' }))?.productsByTag).toMatchObject({
        totalCount: 1,
        edges: [{ node: { id: '1123-product-1' } }],
      });
    } finally {
      vi.unstubAllEnvs();
      await server.stop();
      await writer`delete from product_tags where id like '1123-link-%'`;
      await writer`delete from tags where id = '1123-alias'`;
      await writer`delete from tags where id in ('1123-private', '1123-representative')`;
      await writer`delete from products where id like '1123-product-%'`;
      await writer`delete from categories where id like '1123-cat-%'`;
    }
  });

  describe('카테고리 사전', () => {
    let server: ApolloServer<{ getRoles: () => Promise<string[]> }>;
    const create =
      'mutation($input: AdminCreateCategoryInput!) { adminCreateCategory(input: $input) { id slug labelKo labelEn } }';
    const rename =
      'mutation($input: AdminRenameCategoryInput!) { adminRenameCategory(input: $input) { id slug labelKo labelEn } }';
    const dictionary = '{ adminCategoryDictionary { id slug labelKo labelEn version productCount } }';
    const lookup = 'query($slug: String!) { categoryBySlug(slug: $slug) { id slug labelKo labelEn } }';

    beforeAll(async () => {
      const repository = new PostgresqlCategoryRepository(db);
      const getCategories = new GetCategories(repository);
      const admin = new AdminCategoryDictionaryResolver(new ManageCategoryDictionary(repository));
      const publicResolver = new CategoryQueryResolver(getCategories, new GetCategoryBySlug(repository));
      server = new ApolloServer({
        schema: buildSchemaSync({
          resolvers: [AdminCategoryDictionaryResolver, CategoryQueryResolver],
          authChecker: createAuthChecker(),
          container: { get: resolver => (resolver === AdminCategoryDictionaryResolver ? admin : publicResolver) },
        }),
        formatError: (formatted, error) => formatServerError(formatted, error, false),
      });
      await server.start();
    });

    afterAll(async () => {
      await server.stop();
    });

    async function execute(query: string, variables: Record<string, unknown> = {}, roles: string[] = ['admin']) {
      const response = await server.executeOperation(
        { query, variables },
        { contextValue: { getRoles: async () => roles } }
      );
      if (response.body.kind !== 'single') throw new Error('Expected a single GraphQL response');
      return response.body.singleResult;
    }

    it('관리자가 만든 빈 카테고리를 100개 이후에도 관리 목록, 조사 선택기와 공개 주소에서 읽는다', async () => {
      const slug = '806-category-dictionary';
      const input = { slug, labelKo: 'Zulu 테스트 분류', labelEn: 'Test category' };
      try {
        for (const response of [
          await execute(create, { input }, []),
          await execute(rename, { input: { id: 'unknown', labelKo: '이름', labelEn: 'Name', expectedVersion: 1 } }, []),
          await execute(dictionary, {}, []),
        ]) {
          expect(response.errors?.[0]?.extensions?.code).toBe('UNAUTHORIZED');
        }
        const created = await execute(create, { input });
        expect(created.errors).toBeUndefined();
        const id = (created.data?.adminCreateCategory as { id: string }).id;
        expect(
          (await execute(create, { input: { ...input, labelKo: '다른 이름' } })).errors?.[0]?.extensions?.code
        ).toBe('product/category-slug-already-exists');
        for (const invalid of [
          { ...input, slug: 'invalid/slug' },
          { ...input, slug: '806-empty-label', labelEn: ' ' },
          { ...input, slug: '806-long-label', labelKo: '가'.repeat(101) },
        ]) {
          expect((await execute(create, { input: invalid })).errors?.[0]?.extensions?.code).toBe(
            'product/invalid-args'
          );
        }
        await writer`insert into categories (id, slug, label_ko, label_en)
          select '806-before-' || i, '806-before-' || i, 'Alpha ' || i, 'Earlier category ' || i
          from generate_series(1, 100) as i`;
        expect((await execute('{ categories(first: 100) { id } }', {}, [])).data?.categories).not.toContainEqual({
          id,
        });
        expect((await execute(dictionary)).data?.adminCategoryDictionary).toContainEqual({
          id,
          ...input,
          version: 1,
          productCount: 0,
        });
        expect((await execute('{ categories(first: 2147483647) { id } }', {}, [])).data?.categories).toContainEqual({
          id,
        });
        expect((await execute(lookup, { slug }, [])).data?.categoryBySlug).toEqual({ id, ...input });
      } finally {
        await writer`delete from categories where slug = ${slug} or slug like '806-before-%'`;
      }
    });

    it('이름과 연결 서비스 revision을 원자 저장하고 오래되거나 동일한 쓰기를 구분한다', async () => {
      const id = '806-rename-category';
      const slug = id;
      const owners = ['806-category-owner-a', '806-category-owner-b'];
      const storedProducts = () => writer`select id, category_ids, content_revision
        from products where id in ${writer(owners)} order by id`;
      const intents = () => writer`select product_id, kind, source_revision
        from product_content_sync_intents where product_id in ${writer(owners)} order by product_id, source_revision`;
      const previousRegistrar = Container.has(ProductContentSyncRegistrarToken)
        ? Container.get(ProductContentSyncRegistrarToken)
        : undefined;
      Container.set(ProductContentSyncRegistrarToken, { register: registerProductContentSync });
      try {
        await writer`insert into categories (id, slug, label_ko, label_en)
          values (${id}, ${slug}, '이전 분류', 'Old category')`;
        await writer`insert into products (id, slug, name, summary, description, logo_url, category_ids, published_at)
          select owner, owner, 'Category owner', 'summary', 'description', '', ${JSON.stringify([id])}::json, now()
          from unnest(${writer.array(owners)}::text[]) as owner`;
        const input = { id, labelKo: '정정된 분류', labelEn: 'Revised category', expectedVersion: 1 };
        const before = await storedProducts();
        const renamed = await execute(rename, { input });
        expect(renamed.errors).toBeUndefined();
        expect(renamed.data?.adminRenameCategory).toEqual({ id, slug, labelKo: input.labelKo, labelEn: input.labelEn });
        expect((await execute(rename, { input })).errors?.[0]?.extensions?.code).toBe(
          'product/category-version-conflict'
        );
        expect((await execute(rename, { input: { ...input, expectedVersion: 2 } })).errors).toBeUndefined();
        expect(await storedProducts()).toEqual(before.map(product => ({ ...product, content_revision: '1' })));
        expect(await intents()).toEqual(
          owners.map(product_id => ({ product_id, kind: 'search', source_revision: '1' }))
        );
        expect((await execute(dictionary)).data?.adminCategoryDictionary).toContainEqual({
          id,
          slug,
          labelKo: input.labelKo,
          labelEn: input.labelEn,
          version: 2,
          productCount: 2,
        });
        expect((await execute(lookup, { slug }, [])).data?.categoryBySlug).toEqual(renamed.data?.adminRenameCategory);
      } finally {
        if (previousRegistrar) Container.set(ProductContentSyncRegistrarToken, previousRegistrar);
        else Container.remove(ProductContentSyncRegistrarToken);
        await writer`delete from product_content_sync_intents where product_id in ${writer(owners)}`;
        await writer`delete from products where id in ${writer(owners)}`;
        await writer`delete from categories where id = ${id}`;
      }
    });

    it('연결 서비스가 101개면 거절하고 100개면 이름과 version을 바꾼다', async () => {
      const id = '806-cap-category';
      try {
        await writer`insert into categories (id, slug, label_ko, label_en)
          values (${id}, ${id}, '이전 이름', 'Previous name')`;
        await writer`insert into products (id, slug, name, summary, description, logo_url, category_ids)
          select '806-cap-' || i, '806-cap-' || i, 'Additional owner', '', '', '', ${JSON.stringify([id])}::json
          from generate_series(1, 101) as i`;
        const denied = await execute(rename, {
          input: { id, labelKo: '새 이름', labelEn: 'Above the limit', expectedVersion: 1 },
        });
        expect(denied.errors?.[0]?.extensions?.code).toBe('product/category-owner-limit');
        expect((await execute(dictionary)).data?.adminCategoryDictionary).toContainEqual({
          id,
          slug: id,
          labelKo: '이전 이름',
          labelEn: 'Previous name',
          version: 1,
          productCount: 101,
        });
        await writer`delete from products where id = '806-cap-101'`;
        const input = { id, labelKo: '새 이름', labelEn: 'At the limit', expectedVersion: 1 };
        // The smaller ownership tests exercise real content writes. Isolate the owner limit here.
        const checkpoints = vi
          .spyOn(productContentSync, 'beginProductContentWrite')
          .mockResolvedValue(async () => undefined);
        try {
          const accepted = await execute(rename, { input });
          expect(accepted.errors).toBeUndefined();
          expect(checkpoints).toHaveBeenCalledTimes(100);
        } finally {
          checkpoints.mockRestore();
        }
        expect((await execute(dictionary)).data?.adminCategoryDictionary).toContainEqual({
          id,
          slug: id,
          labelKo: input.labelKo,
          labelEn: input.labelEn,
          version: 2,
          productCount: 100,
        });
      } finally {
        await writer`delete from products where id like '806-cap-%'`;
        await writer`delete from categories where id = ${id}`;
      }
    });
  });

  it('관리자 분류 변경을 공개 목록과 추천 후보에 반영하고 실패 시 원자적으로 되돌린다', async () => {
    const productId = '764-category-product';
    const slug = '764-product-slug';
    const [a, b, c] = ['764-cat-a', '764-cat-b', '764-cat-c'] as const;
    const categorySlug = (id: string) => `${id}-slug`;
    const productRepository = new PostgresqlProductRepository(db);
    const categoryRepository = new PostgresqlCategoryRepository(db);
    const adminResolver = new AdminProductCategoriesResolver(
      new GetProduct(productRepository),
      new GetCategories(categoryRepository),
      new UpdateProductCategories(productRepository)
    );
    const publicResolver = Object.assign(Object.create(ProductQueryResolver.prototype), {
      getProductsByCategoryUseCase: new GetProductsByCategory(productRepository, categoryRepository),
    });
    const server = new ApolloServer({
      schema: buildSchemaSync({
        resolvers: [AdminProductCategoriesResolver, ProductQueryResolver],
        authChecker: createAuthChecker(),
        container: {
          get: resolver => (resolver === AdminProductCategoriesResolver ? adminResolver : publicResolver),
        },
      }),
      formatError: (formatted, error) => formatServerError(formatted, error, false),
    });
    const run = async (query: string, variables: Record<string, unknown>, roles: string[] = ['admin']) => {
      const result = await server.executeOperation(
        { query, variables },
        { contextValue: { getRoles: async () => roles } }
      );
      if (result.body.kind !== 'single') throw new Error('Expected a single GraphQL response');
      return result.body.singleResult;
    };
    const adminQuery = print(AdminProductCategorySelectionOnProductDetailCategorySectionDocument);
    const mutation = print(UpdateProductCategoriesOnProductDetailCategorySectionDocument);
    const legacyMutation =
      'mutation($productId: ID!, $categoryIds: [ID!]!) { updateProductCategories(productId: $productId, categoryIds: $categoryIds) }';
    const categoryQuery = 'query($slug: String!) { productsByCategory(slug: $slug) { edges { node { id } } } }';
    const expectMembership = async (categoryId: string, isMember: boolean) => {
      const result = await run(categoryQuery, { slug: categorySlug(categoryId) }, []);
      expect(result.errors).toBeUndefined();
      expect(result.data?.productsByCategory).toEqual({
        edges: isMember ? [{ node: { id: productId } }] : [],
      });
      const candidates = await productRepository.findPublishedByCategoryIdAndLimit(categoryId, 30);
      expect(candidates.map(product => product.id)).toEqual(isMember ? [productId] : []);
    };
    const intents = () => writer`select kind, source_revision from product_content_sync_intents
      where product_id = ${productId} order by source_revision`;
    const storedProduct = async () => {
      const [row] =
        await writer`select id, slug, description, category_ids, content_revision from products where id = ${productId}`;
      return row;
    };
    const previousRegistrar = Container.has(ProductContentSyncRegistrarToken)
      ? Container.get(ProductContentSyncRegistrarToken)
      : undefined;
    let failRegistration = false;
    Container.set(ProductContentSyncRegistrarToken, {
      register: async (...args: Parameters<typeof registerProductContentSync>) => {
        await registerProductContentSync(...args);
        if (failRegistration) throw new Error('fixture failed before commit');
      },
    });
    vi.stubEnv('CURSOR_SIGNATURE_SECRET', 'category-membership-fixture-secret');
    try {
      await server.start();
      await writer`insert into categories (id, slug, label_ko, label_en) values
        (${a}, ${categorySlug(a)}, '분류 A', 'Category A'),
        (${b}, ${categorySlug(b)}, '분류 B', 'Category B'),
        (${c}, ${categorySlug(c)}, '분류 C', 'Category C')`;
      await writer`insert into products (id, slug, name, summary, description, logo_url, category_ids, published_at)
        values (${productId}, ${slug}, 'Category fixture', 'summary', 'description', '',
          ${JSON.stringify([a, b])}::json, now())`;
      await writer`insert into tags (id, name, type) values (${productId}, '764-fixture-tag', 'Simple')`;
      await writer`insert into product_tags (id, product_id, tag_id) values (${productId}, ${productId}, ${productId})`;
      const before = await storedProduct();
      const initial = await run(adminQuery, { slug });
      expect(initial.errors).toBeUndefined();
      expect(initial.data?.adminProductCategorySelection).toMatchObject({
        productId,
        categoryIds: [a, b],
        categories: expect.arrayContaining([{ id: c, slug: categorySlug(c), labelKo: '분류 C' }]),
      });
      for (const denied of [
        await run(adminQuery, { slug }, []),
        await run(mutation, { productId, categoryIds: [c], expectedCategoryIds: [a, b] }, []),
      ]) {
        expect(denied.errors?.[0]?.extensions?.code).toBe('UNAUTHORIZED');
      }
      const missing = await run(mutation, {
        productId,
        categoryIds: [a, '764-missing'],
        expectedCategoryIds: [a, b],
      });
      expect(missing.errors?.[0]?.extensions?.code).toBe('product/category-not-found');
      expect(await storedProduct()).toEqual(before);
      expect(await intents()).toEqual([]);
      await expectMembership(b, true);
      await expectMembership(c, false);

      const [editingSession] = await reader`select pg_backend_pid() as pid`;
      let pendingSave: Promise<Awaited<ReturnType<typeof run>>> | undefined;
      try {
        await drizzle(writer).transaction(async tx => {
          await new PostgresqlProductRepository(tx as Drizzle).replaceCategoryIds(productId, [a, c], [a, b]);
          pendingSave = run(mutation, { productId, categoryIds: [b], expectedCategoryIds: [a, b] });
          void pendingSave.catch(() => {});
          await vi.waitFor(async () => {
            const [row] = await tx.execute(
              sql`select pg_backend_pid() = any(pg_blocking_pids(${Number(editingSession.pid)})) as blocked`
            );
            expect(row?.blocked).toBe(true);
          });
        });
      } finally {
        await Promise.allSettled([pendingSave]);
      }
      const stale = await pendingSave!;
      expect(await storedProduct()).toEqual({ ...before, category_ids: [a, c], content_revision: '1' });
      expect(stale.errors?.[0]?.extensions?.code).toBe('product/category-selection-conflict');
      expect(await intents()).toEqual([{ kind: 'search', source_revision: '1' }]);

      const updated = await run(mutation, {
        productId,
        categoryIds: [a, c, a],
        expectedCategoryIds: [a, b],
      });
      expect(updated.errors).toBeUndefined();
      expect(updated.data?.updateProductCategories).toEqual([a, c]);
      const saved = await storedProduct();
      expect(saved).toEqual({
        ...before,
        category_ids: [a, c],
        content_revision: '1',
      });
      expect(await writer`select tag_id from product_tags where product_id = ${productId}`).toEqual([
        { tag_id: productId },
      ]);
      expect((await run(adminQuery, { slug })).data?.adminProductCategorySelection).toMatchObject({
        categoryIds: [a, c],
      });
      await expectMembership(a, true);
      await expectMembership(b, false);
      await expectMembership(c, true);

      const omittedBaseline = await run(legacyMutation, { productId, categoryIds: [b] });
      expect(omittedBaseline.errors?.[0]?.extensions?.code).toBe('GRAPHQL_VALIDATION_FAILED');
      expect(await storedProduct()).toEqual(saved);
      const reordered = await run(mutation, {
        productId,
        categoryIds: [c, a],
        expectedCategoryIds: [a, c],
      });
      expect(reordered.data?.updateProductCategories).toEqual([a, c]);
      failRegistration = true;
      const rolledBack = await run(mutation, { productId, categoryIds: [], expectedCategoryIds: [a, c] });
      expect(rolledBack.errors?.[0]?.extensions?.code).toBe('INTERNAL_SERVER_ERROR');
      expect(await storedProduct()).toEqual(saved);
      expect(await intents()).toEqual([{ kind: 'search', source_revision: '1' }]);

      failRegistration = false;
      const cleared = await run(mutation, { productId, categoryIds: [], expectedCategoryIds: [c, a] });
      expect(cleared.data?.updateProductCategories).toEqual([]);
      await expectMembership(a, false);
      await expectMembership(c, false);
      expect(await intents()).toEqual([
        { kind: 'search', source_revision: '1' },
        { kind: 'search', source_revision: '2' },
      ]);
    } finally {
      await server.stop();
      await writer`delete from product_content_sync_intents where product_id = ${productId}`;
      await writer`delete from product_tags where product_id = ${productId}`;
      await writer`delete from tags where id = ${productId}`;
      await writer`delete from products where id = ${productId}`;
      await writer`delete from categories where id in (${a}, ${b}, ${c})`;
      if (previousRegistrar) Container.set(ProductContentSyncRegistrarToken, previousRegistrar);
      else Container.remove(ProductContentSyncRegistrarToken);
      vi.unstubAllEnvs();
    }
  });

  it('관리자 스크린샷 분류를 일괄 조회하고 저장·해제한 분류를 공개 필터에 반영한다', async () => {
    const productId = '651-ui-elements';
    const slug = productId;
    const classified = '651-shot-classified';
    const unclassified = '651-shot-unclassified';
    const productRepository = new PostgresqlProductRepository(db);
    const screenshotRepository = new PostgresqlProductScreenshotRepository(db);
    const instances = new Map<unknown, object>([
      [
        ProductQueryResolver,
        Object.assign(Object.create(ProductQueryResolver.prototype), {
          getProductUseCase: new GetProduct(productRepository),
          getPublishedProductUseCase: new GetPublishedProduct(productRepository),
          getProductScreenshotsUseCase: new GetProductScreenshots(screenshotRepository),
        }),
      ],
      [
        ProductMutationResolver,
        Object.assign(Object.create(ProductMutationResolver.prototype), {
          updateProductScreenshotUseCase: new UpdateProductScreenshot(screenshotRepository),
        }),
      ],
      [ScreenshotFieldResolver, new ScreenshotFieldResolver(screenshotRepository)],
      [
        VisualScreenshotQueryResolver,
        new VisualScreenshotQueryResolver(new GetVisualScreenshots(screenshotRepository), undefined!, undefined!),
      ],
    ]);
    const server = new ApolloServer({
      schema: buildSchemaSync({
        resolvers: [
          ProductQueryResolver,
          ProductMutationResolver,
          ScreenshotFieldResolver,
          VisualScreenshotQueryResolver,
        ],
        authChecker: createAuthChecker(),
        container: {
          get: resolver => instances.get(resolver),
        },
      }),
      formatError: (formatted, error) => formatServerError(formatted, error, false),
    });
    const run = async (query: string, variables: Record<string, unknown>, roles: string[] = ['admin']) => {
      const result = await server.executeOperation(
        { query, variables },
        { contextValue: { getRoles: async () => roles } }
      );
      if (result.body.kind !== 'single') throw new Error('Expected a single GraphQL response');
      return result.body.singleResult;
    };
    const adminQuery = `query($slug: String!) { tempProductBySlug(slug: $slug) { screenshots { id uiElements } } }`;
    const update = `mutation($input: UpdateProductScreenshotInput!) { updateProductScreenshot(input: $input) { screenshot { id } } }`;
    const visual = `query($slug: String!, $element: VisualUiElement!) {
      visualScreenshots(productSlug: $slug, uiElements: [$element]) { totalCount edges { node { id } } }
    }`;
    const expectClassifications = async (expected: string[]) => {
      const result = await run(adminQuery, { slug });
      expect(result.errors).toBeUndefined();
      expect(result.data?.tempProductBySlug).toEqual({
        screenshots: [
          { id: classified, uiElements: expected },
          { id: unclassified, uiElements: [] },
        ],
      });
    };
    const expectFiltered = async (element: string, hasMatch: boolean) => {
      const result = await run(visual, { slug, element }, []);
      expect(result.errors).toBeUndefined();
      expect(result.data?.visualScreenshots).toEqual(
        hasMatch ? { totalCount: 1, edges: [{ node: { id: classified } }] } : { totalCount: 0, edges: [] }
      );
    };

    vi.stubEnv('CURSOR_SIGNATURE_SECRET', 'screenshot-classification-test-secret');
    try {
      await server.start();
      // The screenshot mutation uses the production transaction. Keep other metadata stable so this fixture only changes UI elements.
      await writer`insert into products (id, name, slug, summary, logo_url, published_at)
        values (${productId}, 'UI fixture', ${slug}, 'summary', 'https://example.com/logo.png', now())`;
      await writer`insert into product_screenshots (id, product_id, image_url, image_alt) values
        (${classified}, ${productId}, 'https://example.com/screen-a.png', 'screen'),
        (${unclassified}, ${productId}, 'https://example.com/screen-b.png', 'screen')`;
      await writer`insert into product_screenshot_ui_elements (id, screenshot_id, element) values
        ('651-tag-card', ${classified}, 'CARD'), ('651-tag-button', ${classified}, 'BUTTON')`;

      await expectClassifications(['BUTTON', 'CARD']);
      const classificationReads = () =>
        selectQueries.filter(query => query.includes('from "product_screenshot_ui_elements"')).length;
      expect(classificationReads()).toBe(1);
      const denied = await run(adminQuery.replace('tempProductBySlug', 'productBySlug'), { slug }, []);
      expect(denied.errors?.[0]).toMatchObject({
        path: ['productBySlug', 'screenshots', 0, 'uiElements'],
        extensions: { code: 'UNAUTHORIZED' },
      });
      expect(classificationReads()).toBe(1);

      const input = { id: classified, imageAlt: 'screen' };
      expect((await run(update, { input })).errors).toBeUndefined();
      await expectClassifications(['BUTTON', 'CARD']);
      await expectFiltered('BUTTON', true);
      expect(
        (
          await run(update, {
            input: { ...input, uiElements: ['CARD', 'SEARCH_BAR'] },
          })
        ).errors
      ).toBeUndefined();
      await expectClassifications(['CARD', 'SEARCH_BAR']);
      await expectFiltered('BUTTON', false);
      await expectFiltered('SEARCH_BAR', true);
      expect((await run(update, { input: { ...input, uiElements: [] } })).errors).toBeUndefined();
      await expectClassifications([]);
      await expectFiltered('SEARCH_BAR', false);
    } finally {
      vi.unstubAllEnvs();
      await server.stop();
      await writer`delete from product_screenshots where product_id = ${productId}`;
      await writer`delete from products where id = ${productId}`;
    }
  });

  describe('관리자 상품 목록의 양방향 페이지 경계', () => {
    let server: ApolloServer;
    beforeEach(() => vi.stubEnv('CURSOR_SIGNATURE_SECRET', 'product-pagination-test-secret'));
    beforeAll(async () => {
      const unused = undefined!;
      const resolver = new ProductQueryResolver(
        unused,
        unused,
        new GetAllProducts(new PostgresqlProductRepository(db)),
        unused,
        unused,
        unused,
        unused,
        unused,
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
      // This suite needs its own server; createServer caches the app's singleton.
      server = new ApolloServer({
        schema: buildSchemaSync({
          resolvers: [ProductQueryResolver],
          authChecker: createAuthChecker(),
          container: { get: () => resolver },
        }),
        formatError: (formatted, error) => formatServerError(formatted, error, false),
      });
      await server.start();
    });
    afterAll(async () => {
      if (server) await server.stop();
    });
    afterEach(async () => {
      await writer`delete from products where slug like 'pagination-%'`;
      vi.unstubAllEnvs();
    });
    // The legacy allProducts list stays in the schema until the admin list query replaces every caller.
    const legacyProductListQuery = `
      query LegacyProductList($first: Int, $after: String, $last: Int, $before: String) {
        allProducts(first: $first, after: $after, last: $last, before: $before) {
          edges { cursor node { id logoUrl slug name summary } }
          pageInfo { endCursor hasNextPage startCursor hasPreviousPage }
          totalCount
        }
      }
    `;
    type LegacyProductListPage = {
      edges: { cursor: string; node: { id: string } }[];
      pageInfo: {
        endCursor: string | null;
        hasNextPage: boolean;
        startCursor: string | null;
        hasPreviousPage: boolean;
      };
      totalCount: number;
    };
    const run = async (variables: { first?: number; after?: string | null; last?: number; before?: string | null }) => {
      const result = await server.executeOperation(
        { query: legacyProductListQuery, variables },
        { contextValue: { getRoles: async () => ['admin'] } }
      );
      if (result.body.kind !== 'single') throw new Error('Expected a single GraphQL response');
      expect(result.body.singleResult.errors).toBeUndefined();
      return (result.body.singleResult.data as { allProducts: LegacyProductListPage }).allProducts;
    };
    it.each([0, 1, 49, 50, 51, 100, 101])(
      '%i개를 실제 목록 operation으로 누락·중복 없이 앞뒤로 조회한다',
      async count => {
        await writer`delete from products`;
        const ids = Array.from({ length: count }, (_, index) => `page-${String(count - index).padStart(3, '0')}`);
        if (count) {
          await writer`insert into products ${writer(
            [...ids].reverse().map(id => ({
              id,
              slug: `pagination-${id}`,
              name: id,
              summary: '',
              logo_url: '',
            }))
          )}`;
        }
        let page = await run({ first: 50 });
        expect(page.totalCount).toBe(count);
        expect(page.pageInfo.hasPreviousPage).toBe(false);
        const seen = page.edges.map(edge => edge.node.id);
        const pages = [page];
        while (page.pageInfo.hasNextPage) {
          page = await run({ first: 50, after: page.pageInfo.endCursor });
          expect(page.edges.length).toBeGreaterThan(0);
          expect(page.edges.length).toBeLessThanOrEqual(50);
          seen.push(...page.edges.map(edge => edge.node.id));
          pages.push(page);
        }
        expect(seen).toEqual(ids);
        for (let index = pages.length - 2; index >= 0; index--) {
          page = await run({ last: 50, before: page.pageInfo.startCursor });
          expect(page).toEqual(pages[index]);
        }
        expect(page.pageInfo.hasPreviousPage).toBe(false);
        expect(page.edges.map(edge => edge.node.id)).toEqual(ids.slice(0, 50));
        const last = await run({ last: 50 });
        expect(last.edges.map(edge => edge.node.id)).toEqual(ids.slice(-50));
        expect(last.pageInfo).toMatchObject({
          hasNextPage: false,
          hasPreviousPage: count > 50,
        });
      }
    );
  });

  describe('상품 편집 검증과 공개 GraphQL 오류', () => {
    const slugs: string[] = [];
    let server: ApolloServer;
    const previousRegistrar = Container.has(ProductContentSyncRegistrarToken)
      ? Container.get(ProductContentSyncRegistrarToken)
      : undefined;
    let holdRegistration: (() => Promise<void>) | undefined;
    const run = async (
      query: string,
      variables: Record<string, unknown>,
      target = server,
      extensions?: Record<string, unknown>,
      admin = true
    ) => {
      const result = await target.executeOperation(
        { query, variables, extensions },
        {
          contextValue: {
            getRoles: async () => (admin ? ['admin'] : []),
            getUserIdOrThrow: async () => 'fixture-editor',
          },
        }
      );
      if (result.body.kind !== 'single') throw new Error('Expected a single GraphQL response');
      return result.body.singleResult;
    };
    const editingServer = (database: Drizzle) => {
      const repository = new PostgresqlProductRepository(database);
      const getProduct = new GetProduct(repository);
      const mutations = new ProductCoreMutationResolver(
        new CreateProduct(repository),
        new EditProduct(repository),
        undefined as never,
        getProduct,
        undefined as never
      );
      const queries = Object.assign(Object.create(ProductQueryResolver.prototype), { getProductUseCase: getProduct });
      const history = new AdminProductContentHistoryResolver(new PostgresqlProductContentHistory(database));
      const drafts = new AdminProductContentDraftResolver(new PostgresqlProductContentDraft(database));
      return new ApolloServer({
        schema: buildSchemaSync({
          resolvers: [
            ProductMutationResolver,
            ProductQueryResolver,
            AdminProductContentHistoryResolver,
            AdminProductContentDraftResolver,
          ],
          authChecker: createAuthChecker(),
          container: {
            get: type => {
              if (type === ProductQueryResolver) return queries;
              if (type === AdminProductContentHistoryResolver) return history;
              if (type === AdminProductContentDraftResolver) return drafts;
              return mutations;
            },
          },
          skipCheck: true,
        }),
        formatError: (formatted, error) => formatServerError(formatted, error, false),
        plugins: [createGraphQLDescriptionPrecondition()],
      });
    };
    beforeAll(async () => {
      Container.set(ProductContentSyncRegistrarToken, {
        register: async (...args: Parameters<typeof registerProductContentSync>) => {
          await registerProductContentSync(...args);
          await holdRegistration?.();
        },
      });
      server = editingServer(db);
      await server.start();
    });
    afterEach(async () => {
      for (const slug of slugs.splice(0)) {
        await writer`delete from product_description_jobs where product_id in (select id from products where slug = ${slug})`;
        await writer`delete from translation_jobs where entity_id in (select id from products where slug = ${slug})`;
        await writer`delete from product_content_sync_intents where product_id in (select id from products where slug = ${slug})`;
        await writer`delete from products where slug = ${slug}`;
      }
    });
    afterAll(async () => {
      if (server) await server.stop();
      if (previousRegistrar) Container.set(ProductContentSyncRegistrarToken, previousRegistrar);
      else Container.remove(ProductContentSyncRegistrarToken);
    });

    const historyQuery = `query ($slug: String!, $before: String) {
      adminProductContentHistory(slug: $slug, before: $before) {
        productId nextBefore entries { revision previousRevision reason editorId changedAt }
      }
    }`;
    const snapshotQuery = `query ($productId: ID!, $sourceRevision: String, $before: Boolean!) {
      adminProductContentSnapshot(productId: $productId, sourceRevision: $sourceRevision, before: $before) {
        revision name summary description
      }
    }`;
    const restorePreviewQuery = `query ($productId: ID!, $sourceRevision: String!, $before: Boolean!) {
      adminProductContentRestorePreview(productId: $productId, sourceRevision: $sourceRevision, before: $before) {
        revision name summary description
      }
    }`;
    const restoreMutation = `mutation ($input: RestoreAdminProductContentInput!) {
      restoreAdminProductContent(input: $input) { id name summary description }
    }`;

    async function contentHistoryFixture() {
      const id = randomUUID().slice(0, 26);
      const slug = `history-${id}`;
      slugs.push(slug);
      const original = {
        name: '이전 이름',
        summary: '이전 요약',
        description: '<p>삭제된 본문 문장</p><ol><li>이전 항목</li></ol>',
      };
      const changed = { name: '새 이름', summary: '새 요약', description: '<p>새 문장</p>' };
      await writer`insert into products (id, slug, name, summary, description, logo_url, published_at, content_revision)
        values (${id}, ${slug}, ${original.name}, ${original.summary}, ${original.description}, '', now(), 5)`;
      const query = (admin = true) => run(historyQuery, { slug }, server, undefined, admin);
      const snapshot = (sourceRevision?: string, before = false, admin = true) =>
        run(snapshotQuery, { productId: id, sourceRevision, before }, server, undefined, admin);
      const edit = async (input: { name: string; summary: string; description: string }) => {
        const state = await readDraft(slug);
        const revision = (state.data?.adminProductContentDraft as { revision: string }).revision;
        const saved = await saveDraft({ productId: id, expectedRevision: revision, ...input });
        expect(saved.errors).toBeUndefined();
        const { draftVersion } = saved.data?.saveAdminProductContentDraft as { draftVersion: string };
        return publishDraft({ productId: id, expectedRevision: revision, expectedDraftVersion: draftVersion });
      };
      const restore = (expectedRevision: string, admin = true) =>
        run(
          restoreMutation,
          {
            input: { productId: id, expectedRevision, sourceRevision: '6', restoreBefore: true },
          },
          server,
          undefined,
          admin
        );
      return { id, slug, original, changed, query, snapshot, edit, restore };
    }

    const readDraft = (slug: string, admin = true) =>
      run(
        `query($slug: String!) {
      adminProductContentDraft(slug: $slug) {
        enabled revision current {name summary description} draft {draftVersion baseRevision name summary description editorId}
      }
    }`,
        { slug },
        server,
        undefined,
        admin
      );

    const saveDraft = (input: Record<string, unknown>) =>
      run(
        `mutation($input: SaveAdminProductContentDraftInput!) {
      saveAdminProductContentDraft(input: $input) {draftVersion baseRevision name summary description editorId}
    }`,
        { input }
      );

    const publishDraft = (input: Record<string, unknown>) =>
      run(
        `mutation($input: AdminProductContentDraftRevisionInput!) {
      publishAdminProductContentDraft(input: $input) {name summary description}
    }`,
        { input }
      );

    it('예전 이름을 다시 쓰면 수정본 발행과 이력 복원 모두 그 이름을 이전 이름에서 뺀다', async () => {
      const { id, original, changed, edit, restore } = await contentHistoryFixture();
      const previousNames = async () => {
        const [row] = await writer`select previous_names from products where id = ${id}`;
        return row.previous_names;
      };
      await writer`update products set previous_names = ${JSON.stringify([changed.name, '더 옛 이름'])}::json where id = ${id}`;

      expect((await edit(changed)).errors).toBeUndefined();
      expect(await previousNames()).toEqual(['더 옛 이름']);

      await writer`update products set previous_names = ${JSON.stringify([original.name, '더 옛 이름'])}::json where id = ${id}`;
      const [current] = await writer`select content_revision from products where id = ${id}`;
      expect((await restore(String(current.content_revision))).errors).toBeUndefined();
      expect(await previousNames()).toEqual(['더 옛 이름']);
    });

    async function completedCandidate(productId: string, description: string) {
      const evidence = await new PostgresqlProductDescriptionEvidenceAssembler(drizzle(writer)).assemble(productId);
      const jobId = randomUUID();
      await writer`insert into product_description_jobs
        (id, product_id, status, candidate_html, evidence_hash, evidence_hash_version, base_description_hash, usage_conditions_snapshot)
        values (${jobId}, ${productId}, 'completed', ${description}, ${evidence.evidenceHash},
          ${evidence.evidenceHashVersion}, ${evidence.baseDescriptionHash},
          ${evidence.usageConditions ? JSON.stringify(evidence.usageConditions) : null}::jsonb)`;
      return jobId;
    }

    it('공개 상품은 수정본으로 편집하고 동일 버전 동시 저장에서 승자만 남긴다', async () => {
      const { id, slug, original, changed } = await contentHistoryFixture();
      const target = { productId: id, expectedRevision: '5' };
      expect((await readDraft(slug, false)).errors?.[0]?.extensions?.code).toBe('UNAUTHORIZED');
      const oldEdit = await run(print(EditProductOnEditProductInfoDocument), { slug, input: { name: changed.name } });
      expect(oldEdit.errors?.[0]?.extensions?.code).toBe('PRODUCT_CONTENT_DRAFT_REQUIRED');
      const { errors: logoErrors } = await run(print(EditProductOnEditProductInfoDocument), {
        slug,
        input: { logoUrl: 'https://fixture.example/logo.png' },
      });
      expect(logoErrors).toBeUndefined();
      const second = new PostgresqlProductContentDraft(drizzle(writer));
      const initial = await second.save(
        {
          productId: id,
          expectedRevision: 5n,
          expectedDraftVersion: null,
          editorId: 'first',
        },
        original
      );
      const [{ pid }] = await reader`select pg_backend_pid() as pid`;
      let waiting: ReturnType<typeof saveDraft> | undefined;
      try {
        await writer.begin(async tx => {
          await tx`select id from products where id = ${id} for update`;
          waiting = saveDraft({ ...target, ...changed, expectedDraftVersion: initial.draftVersion });
          await expect
            .poll(async () => {
              await tx`select pg_stat_clear_snapshot()`;
              const [row] = await tx`select wait_event_type from pg_stat_activity where pid = ${pid}`;
              return row?.wait_event_type;
            })
            .toBe('Lock');
          await tx`update product_content_drafts set draft_version = ${randomUUID()}, editor_id = 'winner',
            description = '<p>다른 관리자의 수정본</p>' where product_id = ${id}`;
        });
        expect((await waiting)?.errors?.[0]?.extensions?.code).toBe('PRODUCT_CONTENT_DRAFT_CONFLICT');
      } finally {
        await waiting;
      }
      const persisted = (await second.get(slug))?.draft;
      expect(persisted).toMatchObject({ editorId: 'winner', description: '<p>다른 관리자의 수정본</p>' });
      expect(
        await new GetPublishedProduct(new PostgresqlProductRepository(drizzle(writer))).execute({ slug })
      ).toMatchObject(original);
      expect(await writer`select kind from product_content_sync_intents where product_id = ${id}`).toEqual([]);
      const saved = await saveDraft({ ...target, expectedDraftVersion: persisted?.draftVersion, ...changed });
      const savedDraft = saved.data?.saveAdminProductContentDraft as { draftVersion: string };
      const publishInput = { ...target, expectedDraftVersion: savedDraft.draftVersion };
      holdRegistration = () => Promise.reject(new Error('fixture registrar rollback'));
      try {
        expect((await publishDraft(publishInput)).errors?.[0]?.extensions?.code).toBe('INTERNAL_SERVER_ERROR');
      } finally {
        holdRegistration = undefined;
      }
      expect((await second.get(slug))?.draft).toMatchObject({ ...changed, draftVersion: savedDraft.draftVersion });
      expect((await second.get(slug))?.current).toMatchObject(original);
      expect(await writer`select kind from product_content_sync_intents where product_id = ${id}`).toEqual([]);
      expect((await publishDraft(publishInput)).data?.publishAdminProductContentDraft).toEqual(changed);
      expect((await publishDraft(publishInput)).errors?.[0]?.extensions?.code).toBe('PRODUCT_CONTENT_DRAFT_CONFLICT');
      expect((await second.get(slug))?.draft).toBeNull();
      expect(
        await new GetPublishedProduct(new PostgresqlProductRepository(drizzle(writer))).execute({ slug })
      ).toMatchObject(changed);
      expect(
        await writer`select kind, source_revision from product_content_sync_intents where product_id = ${id} order by kind`
      ).toEqual([
        { kind: 'search', source_revision: '7' },
        { kind: 'translation', source_revision: '6' },
      ]);
    });

    describe('수정본을 저장한 뒤 공개본이 바뀌면', () => {
      async function savedDraftFixture() {
        const fixture = await contentHistoryFixture();
        const { id, slug, changed } = fixture;
        const database = drizzle(writer);
        const drafts = new PostgresqlProductContentDraft(database);
        const { draftVersion } = await drafts.save(
          { productId: id, expectedRevision: 5n, expectedDraftVersion: null, editorId: 'first' },
          changed
        );
        const links = new AddProductLink(new PostgresqlProductLinkRepository(database));
        const addLink = () =>
          links.execute({
            productId: id,
            title: '공식 홈페이지',
            link: 'https://example.com',
            displayLink: 'example.com',
            iconUrl: 'https://example.com/icon.png',
          });
        const editSummary = () =>
          new EditProduct(new PostgresqlProductRepository(database)).execute({ id, summary: '다른 공개 요약' });
        const publish = async () => {
          const state = await drafts.get(slug);
          return publishDraft({
            productId: id,
            expectedRevision: String(state?.revision),
            expectedDraftVersion: state?.draft?.draftVersion,
          });
        };
        return { ...fixture, drafts, draftVersion, addLink, editSummary, publish };
      }

      it('링크만 더했으면 비교 없이 수정본을 공개한다', async () => {
        const { slug, changed, drafts, draftVersion, addLink, publish } = await savedDraftFixture();
        await addLink();

        expect(await drafts.get(slug)).toMatchObject({ revision: 6n, draft: { baseRevision: 6n, draftVersion } });
        expect((await publish()).data?.publishAdminProductContentDraft).toEqual(changed);
      });

      it('링크만 더했으면 새로 만든 AI 소개도 수정본에 가져온다', async () => {
        const { id, changed, drafts, draftVersion, addLink } = await savedDraftFixture();
        await addLink();

        const jobId = await completedCandidate(id, '<p>AI 후보</p>');
        const target = { productId: id, expectedRevision: 6n, expectedDraftVersion: draftVersion, editorId: 'first' };
        expect(await drafts.importCandidate({ ...target, jobId })).toMatchObject({
          name: changed.name,
          description: '<p>AI 후보</p>',
          baseRevision: 6n,
        });
      });

      it('다른 상품의 소개가 바뀐 이력은 이 수정본을 막지 않는다', async () => {
        const other = await contentHistoryFixture();
        expect((await other.edit(other.changed)).errors).toBeUndefined();
        const { id, changed, draftVersion, drafts, addLink, publish } = await savedDraftFixture();
        await addLink();

        const jobId = await completedCandidate(id, '<p>AI 후보</p>');
        const target = { productId: id, expectedRevision: 6n, expectedDraftVersion: draftVersion, editorId: 'first' };
        await drafts.importCandidate({ ...target, jobId });
        await addLink();
        expect((await publish()).data?.publishAdminProductContentDraft).toEqual({
          ...changed,
          description: '<p>AI 후보</p>',
        });
      });

      it('요약이 바뀌었으면 그 뒤에 링크를 더해도 비교하고 다시 저장해야 한다', async () => {
        const { id, slug, drafts, draftVersion, addLink, editSummary, publish } = await savedDraftFixture();
        await editSummary();
        await addLink();

        expect(await drafts.get(slug)).toMatchObject({ revision: 7n, draft: { baseRevision: 5n } });
        expect((await publish()).errors?.[0]?.extensions?.code).toBe('PRODUCT_CONTENT_DRAFT_CONFLICT');
        const jobId = await completedCandidate(id, '<p>AI 후보</p>');
        const target = { productId: id, expectedRevision: 7n, expectedDraftVersion: draftVersion, editorId: 'first' };
        await expect(drafts.importCandidate({ ...target, jobId })).rejects.toMatchObject({
          code: 'PRODUCT_CONTENT_DRAFT_CONFLICT',
        });
      });

      it('수정본을 확인한 뒤 공개하기 직전에 요약이 바뀌면 덮어쓰지 않는다', async () => {
        const { id, slug, drafts, draftVersion, addLink, editSummary } = await savedDraftFixture();
        await addLink();
        expect((await drafts.get(slug))?.revision).toBe(6n);
        await editSummary();

        const published = await publishDraft({
          productId: id,
          expectedRevision: '6',
          expectedDraftVersion: draftVersion,
        });
        expect(published.errors?.[0]?.extensions?.code).toBe('PRODUCT_CONTENT_DRAFT_CONFLICT');
        expect((await drafts.get(slug))?.current.summary).toBe('다른 공개 요약');
      });
    });

    it('AI 후보 가져오기는 선택한 상품의 수정본만 갱신하고 공개 이력을 남기지 않는다', async () => {
      const { id, slug, original, changed } = await contentHistoryFixture();
      const other = await contentHistoryFixture();
      const database = drizzle(writer);
      const drafts = new PostgresqlProductContentDraft(database);
      const jobId = await completedCandidate(id, '<p>AI 후보</p>');
      const saved = await drafts.save(
        {
          productId: id,
          expectedRevision: 5n,
          expectedDraftVersion: null,
          editorId: 'first',
        },
        changed
      );
      const command = `mutation($input: ImportAdminProductContentCandidateInput!) {
        importAdminProductContentCandidate(input: $input) {draftVersion name summary description}
      }`;
      const input = { productId: id, expectedRevision: '5', expectedDraftVersion: saved.draftVersion, jobId };
      const wrong = await run(command, { input: { ...input, productId: other.id, expectedDraftVersion: null } });
      expect(wrong.errors?.[0]?.extensions?.code).toBe('STALE_CANDIDATE');
      expect((await drafts.get(other.slug))?.draft).toBeNull();
      const imported = await run(command, { input });
      expect(imported.errors).toBeUndefined();
      const result = imported.data?.importAdminProductContentCandidate as { draftVersion: string };
      expect(result).toMatchObject({ name: changed.name, summary: changed.summary, description: '<p>AI 후보</p>' });
      expect((await drafts.get(slug))?.current).toMatchObject(original);
      expect(await writer`select applied_at from product_description_jobs where id = ${jobId}`).toEqual([
        { applied_at: null },
      ]);
      expect(await writer`select revision from product_content_history where product_id = ${id}`).toEqual([]);
      expect((await run(command, { input })).errors?.[0]?.extensions?.code).toBe('PRODUCT_CONTENT_DRAFT_CONFLICT');

      const editSource = new EditProduct(new PostgresqlProductRepository(database));
      await editSource.execute({ id, summary: '다른 공개 원문' });
      expect(
        (await publishDraft({ productId: id, expectedRevision: '5', expectedDraftVersion: result.draftVersion }))
          .errors?.[0]?.extensions?.code
      ).toBe('PRODUCT_CONTENT_DRAFT_CONFLICT');
      expect((await drafts.get(slug))?.draft?.description).toBe('<p>AI 후보</p>');
      const discarded = await run(
        `mutation($input: AdminProductContentDraftTargetInput!) {
        discardAdminProductContentDraft(input: $input)
      }`,
        { input: { productId: id, expectedDraftVersion: result.draftVersion } }
      );
      expect(discarded.data?.discardAdminProductContentDraft).toBe(true);
      expect((await drafts.get(slug))?.current).toMatchObject({ ...original, summary: '다른 공개 원문' });
    });

    it('검토한 후보의 사용 조건을 공개하고 최신 조건이 바뀌면 수정본을 보존한다', async () => {
      const { id, slug, original } = await contentHistoryFixture();
      const conditions = new PostgresqlProductUsageConditions(drizzle(writer));
      const item = {
        statement: '팀 플랜에서만 지원',
        sourceUrl: 'https://example.com/terms',
        excerpt: 'Team only',
        checkedOn: '2026-12-03',
      };
      const first = await conditions.save({ productId: id, expectedRevision: null, editorId: 'first', items: [item] });
      const block =
        '\n<!--darun:product-usage-conditions:v1-->\n<h2>사용 조건</h2><ul><li>팀 플랜에서만 지원</li></ul>\n<!--/darun:product-usage-conditions:v1-->';
      const command = `mutation($input: ImportAdminProductContentCandidateInput!) {
        importAdminProductContentCandidate(input: $input) {draftVersion usageConditionsHtml usageConditionsChanged}
      }`;
      const importInto = async (expectedRevision: string, expectedDraftVersion: string | null, html: string) => {
        const jobId = await completedCandidate(id, html);
        const imported = await run(command, {
          input: { productId: id, expectedRevision, expectedDraftVersion, jobId },
        });
        expect(imported.errors).toBeUndefined();
        return imported.data?.importAdminProductContentCandidate as {
          draftVersion: string;
          usageConditionsHtml: string;
        };
      };
      const target = { productId: id, expectedRevision: '5' };
      const firstDraft = await importInto('5', null, '<p>후보 본문</p>' + block);
      expect(firstDraft.usageConditionsHtml).toBe(block);
      expect((await snapshotQueryForProduct()).description).toBe(original.description);
      const edited = await saveDraft({
        ...target,
        ...original,
        description: '<p>검토한 본문</p>',
        expectedDraftVersion: firstDraft.draftVersion,
      });
      const editedVersion = (edited.data?.saveAdminProductContentDraft as { draftVersion: string }).draftVersion;
      const applied = await publishDraft({ ...target, expectedDraftVersion: editedVersion });
      expect(applied.data?.publishAdminProductContentDraft).toMatchObject({
        description: '<p>검토한 본문</p>' + block,
      });

      const reviewed = await importInto('6', null, '<p>후속 후보</p>' + block);
      await conditions.save({
        productId: id,
        expectedRevision: first?.revision ?? null,
        editorId: 'second',
        items: [],
      });
      const stale = await publishDraft({
        productId: id,
        expectedRevision: '6',
        expectedDraftVersion: reviewed.draftVersion,
      });
      expect(stale.errors?.[0]?.message).toContain('사용 조건이 바뀌었습니다');
      const saved = await new PostgresqlProductContentDraft(drizzle(writer)).get(slug);
      expect(saved?.draft).toMatchObject({ draftVersion: reviewed.draftVersion, usageConditionsChanged: true });
      expect((await snapshotQueryForProduct()).description).toBe('<p>검토한 본문</p>' + block);

      const cleared = await importInto('6', reviewed.draftVersion, '<p>조건이 없는 후보</p>');
      expect(cleared.usageConditionsHtml).toBe('');
      const published = await publishDraft({
        productId: id,
        expectedRevision: '6',
        expectedDraftVersion: cleared.draftVersion,
      });
      expect(published.data?.publishAdminProductContentDraft).toMatchObject({ description: '<p>조건이 없는 후보</p>' });

      async function snapshotQueryForProduct() {
        const [row] = await writer`select description from products where id = ${id}`;
        return row;
      }
    });

    it('기존 상품의 실제 이전 내용과 확인된 편집자를 권한 있는 관리자에게만 보여 준다', async () => {
      const { original, changed, edit, query, snapshot, restore } = await contentHistoryFixture();
      expect((await query()).data?.adminProductContentHistory).toMatchObject({ entries: [] });
      expect((await query(false)).errors?.[0]?.extensions?.code).toBe('UNAUTHORIZED');
      expect((await snapshot(undefined, false, false)).errors?.[0]?.extensions?.code).toBe('UNAUTHORIZED');
      expect((await edit(changed)).errors).toBeUndefined();
      expect((await edit(changed)).errors).toBeUndefined();
      expect((await query()).data?.adminProductContentHistory).toMatchObject({
        entries: [
          {
            revision: '6',
            previousRevision: '5',
            reason: 'MANUAL',
            editorId: 'fixture-editor',
            changedAt: expect.any(String),
          },
        ],
      });
      expect((await snapshot('6', true)).data?.adminProductContentSnapshot).toMatchObject({
        revision: '5',
        ...original,
      });
      expect((await snapshot('6')).data?.adminProductContentSnapshot).toMatchObject({ revision: '6', ...changed });
      expect((await restore('6', false)).errors?.[0]?.extensions?.code).toBe('UNAUTHORIZED');
    });

    it('소개 블록의 종류만 바꿔도 발행 후 이전 영어 번역을 보류하고 새 번역을 등록한다', async () => {
      const { id, slug, original, edit } = await contentHistoryFixture();
      const description = (kind: string, body: string) =>
        `<section data-description-section="${kind}"><p>${body}</p></section>`;
      const recommendation = description('recommend', '팀과 공유');
      const caution = description('caution', '팀과 공유');
      expect((await edit({ ...original, description: recommendation })).errors).toBeUndefined();

      const translations = new PostgresqlTranslationRepository(db);
      const translation = {
        entityType: 'Product',
        entityId: id,
        locale: 'en',
        field: 'description',
        value: description('recommend', 'Share with your team'),
      };
      await translations.upsertMany([
        {
          ...translation,
          sourceHash: computeSourceHash(recommendation, 'description'),
          model: 'fixture',
          promptVersion: 'fixture',
        },
      ]);
      try {
        const readEnglish = async () => {
          const product = await new GetPublishedProduct(new PostgresqlProductRepository(db)).execute({ slug });
          return new TranslationService(translations).getTranslation({
            ...translation,
            koreanValue: product!.description!,
          });
        };
        expect(await readEnglish()).toBe(translation.value);

        const saved = await edit({ ...original, description: caution });
        expect(saved.errors).toBeUndefined();
        expect(saved.data?.publishAdminProductContentDraft).toMatchObject({ description: caution });
        expect(await readEnglish()).toBe(caution);
        expect(
          await writer`select kind, translation_job_id from product_content_sync_intents
            where product_id = ${id} and source_revision = 7 order by kind`
        ).toEqual([
          { kind: 'search', translation_job_id: null },
          { kind: 'translation', translation_job_id: expect.any(String) },
        ]);
      } finally {
        await writer`delete from translations where entity_id = ${id}`;
      }
    });

    it('동기화 등록이 실패하면 복원 원문, revision, intent와 이력을 함께 되돌린다', async () => {
      const { id, changed, edit, snapshot, restore } = await contentHistoryFixture();
      expect((await edit(changed)).errors).toBeUndefined();
      holdRegistration = () => Promise.reject(new Error('fixture registrar rollback'));
      try {
        expect((await restore('6')).errors?.[0]?.extensions?.code).toBe('INTERNAL_SERVER_ERROR');
      } finally {
        holdRegistration = undefined;
      }
      expect((await snapshot()).data?.adminProductContentSnapshot).toMatchObject({
        revision: '6',
        ...changed,
      });
      expect(await writer`select revision from product_content_history where product_id = ${id}`).toEqual([
        { revision: '6' },
      ]);
      expect(
        await writer`select source_revision from product_content_sync_intents where product_id = ${id} order by kind`
      ).toEqual([{ source_revision: '6' }, { source_revision: '6' }]);
    });

    it('다른 연결의 변경 이후 오래된 복원을 거절하고 새 복원을 한 번만 기록한다', async () => {
      const { id, slug, original, changed, edit, query, snapshot, restore } = await contentHistoryFixture();
      expect((await edit(changed)).errors).toBeUndefined();
      const competingEditor = new EditProduct(new PostgresqlProductRepository(drizzle(writer)));
      await competingEditor.execute({ id, summary: '동시에 변경된 요약' });
      expect((await restore('6')).errors?.[0]?.extensions?.code).toBe('PRODUCT_CONTENT_HISTORY_CONFLICT');
      expect((await restore('7')).data?.restoreAdminProductContent).toMatchObject(original);
      expect((await restore('7')).errors?.[0]?.extensions?.code).toBe('PRODUCT_CONTENT_HISTORY_CONFLICT');
      expect((await restore('8')).errors).toBeUndefined();
      expect((await query()).data?.adminProductContentHistory).toMatchObject({
        entries: [
          { reason: 'RESTORE', revision: '8', editorId: 'fixture-editor' },
          { reason: 'MANUAL', revision: '7', editorId: null },
          { reason: 'MANUAL', revision: '6' },
        ],
      });
      expect((await snapshot('8')).data?.adminProductContentSnapshot).toMatchObject({ revision: '8', ...original });
      expect(
        await new GetPublishedProduct(new PostgresqlProductRepository(drizzle(writer))).execute({ slug })
      ).toMatchObject(original);
      expect(
        await writer`select kind from product_content_sync_intents where product_id = ${id} and source_revision = 8 order by kind`
      ).toEqual([{ kind: 'search' }, { kind: 'translation' }]);
    });

    it('동시 쓰기가 잠금을 풀 때까지 복원이 기다린 뒤 오래된 revision을 거절한다', async () => {
      const { id, changed, edit, restore } = await contentHistoryFixture();
      expect((await edit(changed)).errors).toBeUndefined();
      const [{ pid }] = await reader`select pg_backend_pid() as pid`;
      let request: ReturnType<typeof restore> | undefined;
      try {
        await writer.begin(async tx => {
          await tx`update products set summary = '동시 수정', content_revision = 7 where id = ${id}`;
          request = restore('6');
          await expect
            .poll(async () => {
              await tx`select pg_stat_clear_snapshot()`;
              const [row] = await tx`select wait_event_type from pg_stat_activity where pid = ${pid}`;
              return row?.wait_event_type;
            })
            .toBe('Lock');
        });
        expect((await request)?.errors?.[0]?.extensions?.code).toBe('PRODUCT_CONTENT_HISTORY_CONFLICT');
        expect(await writer`select summary, content_revision from products where id = ${id}`).toEqual([
          { summary: '동시 수정', content_revision: '7' },
        ]);
        expect(await writer`select revision from product_content_history where product_id = ${id}`).toEqual([
          { revision: '6' },
        ]);
      } finally {
        await request;
      }
    });

    async function historyWithUsageConditions(body: string) {
      const fixture = await contentHistoryFixture();
      const { id, original, changed } = fixture;
      const block = (statement: string) =>
        `\n<!--darun:product-usage-conditions:v1-->\n<p>${statement}</p>\n<!--/darun:product-usage-conditions:v1-->`;
      const historical = { ...original, description: body + block('예전 조건') };
      const current = { ...changed, description: changed.description + block('최신 공개 조건') };
      await writer`update products
        set name = ${current.name}, summary = ${current.summary}, description = ${current.description}, content_revision = 6
        where id = ${id}`;
      await writer`insert into product_content_history (product_id, previous_revision, revision, "before", "after", reason, changed_at)
        values (${id}, 5, 6, ${JSON.stringify(historical)}::text::jsonb, ${JSON.stringify(current)}::text::jsonb, 'CANDIDATE', now())`;
      return { ...fixture, current, historical, block };
    }

    it.each([
      ['<p>이전 본문</p>', '<p>이전 본문</p>'],
      ['<div><p>닫히지 않은 본문</p>', '<div><p>닫히지 않은 본문</p></div>'],
    ])('복원 미리보기와 실제 저장은 본문 %s 뒤에 최신 공개 사용 조건을 배치한다', async (body, restoredBody) => {
      const { id, original, restore, snapshot, historical, block } = await historyWithUsageConditions(body);
      expect((await snapshot('6', true)).data?.adminProductContentSnapshot).toMatchObject(historical);
      const restored = { ...original, description: restoredBody + block('최신 공개 조건') };
      const previewVariables = { productId: id, sourceRevision: '6', before: true };
      expect(
        (await run(restorePreviewQuery, previewVariables, server, undefined, false)).errors?.[0]?.extensions?.code
      ).toBe('UNAUTHORIZED');
      expect((await run(restorePreviewQuery, previewVariables)).data?.adminProductContentRestorePreview).toMatchObject({
        revision: '6',
        ...restored,
      });
      expect((await restore('6')).data?.restoreAdminProductContent).toMatchObject(restored);
      expect((await snapshot('7')).data?.adminProductContentSnapshot).toMatchObject(restored);
    });

    it('과거 본문에서 현재 공개 사용 조건을 분리할 수 없으면 미리보기와 저장을 함께 거절한다', async () => {
      const { id, current, restore, snapshot } = await historyWithUsageConditions('<plaintext>과거 본문');
      const selection = { productId: id, sourceRevision: '6', before: true };
      expect((await run(restorePreviewQuery, selection)).errors?.[0]?.extensions?.code).toBe(
        'PRODUCT_CONTENT_HISTORY_UNRESTORABLE'
      );
      expect((await restore('6')).errors?.[0]?.extensions?.code).toBe('PRODUCT_CONTENT_HISTORY_UNRESTORABLE');
      expect((await snapshot()).data?.adminProductContentSnapshot).toMatchObject({ revision: '6', ...current });
      expect(await writer`select revision from product_content_history where product_id = ${id}`).toEqual([
        { revision: '6' },
      ]);
      expect(await writer`select kind from product_content_sync_intents where product_id = ${id}`).toEqual([]);
    });

    it('이력을 revision 순서로 누락과 중복 없이 페이지로 조회하고 다른 상품의 이력으로 복원하지 않는다', async () => {
      const id = randomUUID().slice(0, 26);
      const otherId = randomUUID().slice(0, 26);
      const slug = `history-${id}`;
      const otherSlug = `history-${otherId}`;
      slugs.push(slug, otherSlug);
      await writer`insert into products (id, slug, name, summary, logo_url, content_revision)
        values (${id}, ${slug}, '이름', '요약 12', '', 12), (${otherId}, ${otherSlug}, '다른 상품', '', '', 0)`;
      await writer`insert into product_content_history (product_id, previous_revision, revision, "before", "after", reason, changed_at)
        select ${id}, r - 1, r, jsonb_build_object('name', '이름', 'summary', '요약 ' || (r - 1), 'description', null),
          jsonb_build_object('name', '이름', 'summary', '요약 ' || r, 'description', null), 'MANUAL', now()
        from generate_series(1, 12) as r`;
      const read = async (before?: string) =>
        (await run(historyQuery, { slug, before })).data?.adminProductContentHistory;
      expect(await read()).toMatchObject({
        nextBefore: '3',
        entries: Array.from({ length: 10 }, (_, index) => ({ revision: String(12 - index) })),
      });
      expect(await read('3')).toMatchObject({ nextBefore: null, entries: [{ revision: '2' }, { revision: '1' }] });
      expect(
        (await run(snapshotQuery, { productId: otherId, sourceRevision: '12', before: false })).data
      ).toMatchObject({ adminProductContentSnapshot: null });
      const rejected = await run(restoreMutation, {
        input: {
          productId: otherId,
          expectedRevision: '0',
          sourceRevision: '12',
          restoreBefore: false,
        },
      });
      expect(rejected.errors?.[0]?.extensions?.code).toBe('PRODUCT_CONTENT_HISTORY_NOT_FOUND');
    });

    it.each(['manual', 'candidate'] as const)(
      '%s 저장 이후 오래된 소개 초안을 거절하고 revision과 동기화 기록을 보존한다',
      async firstWriter => {
        const id = randomUUID().slice(0, 26);
        const slug = `description-${id}`;
        slugs.push(slug);
        const original = '<p>Original introduction</p>';
        const savedDescription = '<p>Newer introduction</p>';
        await writer`insert into products (id, slug, name, summary, description, logo_url)
          values (${id}, ${slug}, 'Description fixture', '', ${original}, '')`;
        const mutation = print(EditProductOnEditProductDescriptionDocument);
        const query = print(TempProductBySlugOnEditProductDescriptionDocument);
        const readDescription = async (target = server) => {
          const result = await run(query, { slug }, target);
          expect(result.errors).toBeUndefined();
          return (result.data?.tempProductBySlug as { description: string | null }).description;
        };
        const base = await readDescription();
        expect(base).toBe(original);
        const save = (description: string, expected: string | null, target = server) =>
          run(
            mutation,
            {
              slug,
              input: { description },
            },
            target,
            {
              darunExpectedDescriptionHash:
                expected === null ? null : createHash('sha256').update(expected).digest('hex'),
            }
          );
        const staleDraft = '<p>Stale draft</p>';
        let staleSave;

        if (firstWriter === 'candidate') {
          const jobId = await completedCandidate(id, savedDescription);
          const apply = new ApplyProductDescriptionCandidate(
            new PostgresqlProductDescriptionApplyStore(drizzle(writer))
          );
          expect((await apply.execute({ jobId, editorId: 'candidate-editor' })).product.description).toBe(
            savedDescription
          );
          expect((await apply.execute({ jobId, editorId: 'retry-editor' })).alreadyApplied).toBe(true);
          expect(
            await writer`select reason, editor_id, "after"->>'description' as description
            from product_content_history where product_id = ${id}`
          ).toEqual([{ reason: 'CANDIDATE', editor_id: 'candidate-editor', description: savedDescription }]);
          staleSave = await save(staleDraft, base);
        } else {
          const applicationName = 'darun-description-competing-editor';
          const secondConnection = await openFixtureConnection({
            connect_timeout: 5,
            connection: { application_name: applicationName },
          });
          let secondServer: ReturnType<typeof editingServer> | undefined;
          let firstRequest: ReturnType<typeof save> | undefined;
          let secondRequest: ReturnType<typeof save> | undefined;
          try {
            secondServer = editingServer(drizzle(secondConnection));
            await secondServer.start();
            const secondBase = await readDescription(secondServer);
            expect(secondBase).toBe(original);
            firstRequest = save(savedDescription, base);
            const firstSave = await firstRequest;
            expect(firstSave.errors).toBeUndefined();
            expect(firstSave.data?.editProduct).toMatchObject({ product: { description: savedDescription } });
            secondRequest = save(staleDraft, secondBase, secondServer);
            staleSave = await secondRequest;
          } finally {
            await Promise.allSettled([firstRequest, secondRequest]);
            try {
              await secondServer?.stop();
            } finally {
              await secondConnection.end({ timeout: 5 });
            }
          }
        }

        const product = () => writer`select description, content_revision from products where id = ${id}`;
        const intents = () => writer`select kind, source_revision, status from product_content_sync_intents
          where product_id = ${id} order by source_revision, kind`;
        const jobs = () => writer`select id, status from translation_jobs where entity_id = ${id} order by id`;
        expect(staleSave.errors?.[0]?.extensions?.code).toBe('DESCRIPTION_EDIT_CONFLICT');
        expect(await product()).toEqual([{ description: savedDescription, content_revision: '1' }]);
        expect(await intents()).toEqual([]);
        expect(await jobs()).toEqual([]);
        const malformed = await run(mutation, { slug, input: { description: staleDraft } }, server, {
          darunExpectedDescriptionHash: { unexpected: true },
        });
        expect(malformed.errors?.[0]?.extensions?.code).toBe('INVALID_DESCRIPTION_EDIT_PRECONDITION');
        expect(await product()).toEqual([{ description: savedDescription, content_revision: '1' }]);

        const cleared = await save('', savedDescription);
        expect(cleared.errors).toBeUndefined();
        expect(cleared.data?.editProduct).toMatchObject({
          product: { description: '' },
        });
        expect(await product()).toEqual([{ description: '', content_revision: '2' }]);
      }
    );

    it.each(['a', '한', '😀'])(
      '255개의 %s 문자를 저장하고 초과 입력은 원문·revision·intent를 보존한다',
      async character => {
        const slug = `length-${randomUUID()}`;
        slugs.push(slug);
        const name = character.repeat(255);
        const summary = character.repeat(255);
        const create =
          'mutation($input: CreateProductInput!) { createProduct(input: $input) { product { id name summary } } }';
        const edit =
          'mutation($slug: String!, $input: EditProductInput!) { editProduct(slug: $slug, input: $input) { product { id name summary } } }';
        const input = {
          name,
          summary,
          slug,
          logoUrl: 'https://example.com/logo.png',
        };
        const created = await run(create, { input });
        expect(created.errors).toBeUndefined();
        expect(created.data?.createProduct).toMatchObject({
          product: { name, summary },
        });
        await writer`update products set published_at = now() where slug = ${slug}`;
        const before = await writer`select * from products where slug = ${slug}`;
        const id = before[0].id;
        const intents = await writer`select * from product_content_sync_intents where product_id = ${id} order by id`;
        for (const field of ['name', 'summary']) {
          const oversized = character.repeat(256);
          for (const result of [
            await run(create, {
              input: {
                ...input,
                slug: `${slug}-invalid-${field}`,
                [field]: oversized,
              },
            }),
            await run(edit, { slug, input: { [field]: oversized } }),
          ]) {
            expect(result.errors).toHaveLength(1);
            expect(result.errors?.[0].extensions?.code).toBe('product/invalid-args');
            expect(result.errors?.[0].message).toContain('255');
          }
          expect(await writer`select * from products where slug = ${slug}`).toEqual(before);
          expect(await writer`select * from product_content_sync_intents where product_id = ${id} order by id`).toEqual(
            intents
          );
          expect(await writer`select id from products where slug = ${`${slug}-invalid-${field}`}`).toEqual([]);
        }
        const saved = await saveDraft({
          productId: id,
          expectedRevision: '0',
          name: `새${character.repeat(254)}`,
          summary: '',
        });
        expect(saved.errors).toBeUndefined();
        const { draftVersion } = saved.data?.saveAdminProductContentDraft as { draftVersion: string };
        const corrected = await publishDraft({
          productId: id,
          expectedRevision: '0',
          expectedDraftVersion: draftVersion,
        });
        expect(corrected.errors).toBeUndefined();
        expect((await writer`select name, summary, content_revision from products where id = ${id}`)[0]).toMatchObject({
          name: `새${character.repeat(254)}`,
          summary: '',
          content_revision: '1',
        });
      }
    );
  });

  describe.each(cases)('$table', spec => {
    const seed = async () => {
      await writer`delete from ${writer(spec.table)}`;
      for (const [id, parent, value] of [
        ['row-a', 'parent-a', 'before-a'],
        ['row-b', 'parent-b', 'before-b'],
      ]) {
        const row = {
          ...spec.fields,
          id,
          [spec.parent]: parent,
          [spec.value]: value,
        };
        await writer`insert into ${writer(spec.table)} ${writer(row)}`;
      }
    };
    const valueOf = (row: object) => {
      const fields = row as Record<string, unknown>;
      return fields['title'] ?? fields['name'] ?? fields['imageAlt'] ?? fields['alternativeProductId'];
    };

    it('같은 tick을 배치 조회하고 별도 연결의 commit 후 수정·삭제·빈 목록의 추가를 반영한다', async () => {
      await seed();
      const read = spec.reader(db);
      const batch = () => Promise.all(['parent-b', 'missing', 'parent-a', 'parent-b'].map(read));
      const before = await batch();
      expect(before.map(rows => rows.map(row => row.id))).toEqual([['row-b'], [], ['row-a'], ['row-b']]);
      expect(selectCount).toBe(1);
      await writer.begin(async tx => {
        await tx`update ${tx(spec.table)} set ${tx(spec.value)} = 'after-a' where id = 'row-a'`;
        await tx`delete from ${tx(spec.table)} where id = 'row-b'`;
        const row = {
          ...spec.fields,
          id: 'row-new',
          [spec.parent]: 'missing',
          [spec.value]: 'new-value',
        };
        await tx`insert into ${tx(spec.table)} ${tx(row)}`;
      });
      const after = await batch();
      expect(after.map(rows => rows.map(row => row.id))).toEqual([[], ['row-new'], ['row-a'], []]);
      expect(valueOf(after[2][0])).toBe('after-a');
      expect(valueOf(after[1][0])).toBe('new-value');
      expect(selectCount).toBe(2);
    });

    it('별도 연결의 변경이 rollback되면 기존 값을 유지한다', async () => {
      await seed();
      const read = spec.reader(db);
      expect((await read('parent-a')).map(valueOf)).toEqual(['before-a']);
      await expect(
        writer.begin(async tx => {
          await tx`update ${tx(spec.table)} set ${tx(spec.value)} = 'rolled-back' where id = 'row-a'`;
          await tx`delete from ${tx(spec.table)} where id = 'row-b'`;
          throw new Error('synthetic rollback');
        })
      ).rejects.toThrow('synthetic rollback');
      expect((await read('parent-a')).map(valueOf)).toEqual(['before-a']);
      expect((await read('parent-b')).map(valueOf)).toEqual(['before-b']);
    });
  });

  it('기능을 고쳐도 공개 목록의 순서가 바뀌지 않는다', async () => {
    await writer`delete from product_features`;
    for (const id of ['feature-a', 'feature-b', 'feature-c']) {
      await writer`insert into product_features (id, product_id, name, emoji, summary) values (${id}, 'parent-a', ${id}, 'x', '')`;
    }
    await writer`update product_features set summary = 'edited' where id = 'feature-a'`;

    const features = await new PostgresqlProductFeatureRepository(db).findManyByProductId('parent-a');

    expect(features.map(feature => feature.id)).toEqual(['feature-a', 'feature-b', 'feature-c']);
  });

  describe.each(cases.filter(spec => spec.table.includes('screenshots')))('$table 우선순위', spec => {
    it('삽입 순서와 무관하게 priority DESC·id ASC로 정렬하고 여러 부모를 한 번에 조회한다', async () => {
      await writer`delete from ${writer(spec.table)}`;
      for (const [id, parent, priority] of [
        ['a-low', 'parent-a', -1],
        ['b-high', 'parent-b', 9],
        ['a-tie-z', 'parent-a', 5],
        ['b-low', 'parent-b', 0],
        ['a-high', 'parent-a', 10],
        ['a-tie-a', 'parent-a', 5],
      ] as const) {
        const row = {
          ...spec.fields,
          id,
          [spec.parent]: parent,
          [spec.value]: id,
          priority,
          created_at: '2026-01-01T00:00:00Z',
        };
        await writer`insert into ${writer(spec.table)} ${writer(row)}`;
      }

      const read = spec.reader(db);
      const ids = (rows: { id: string }[]) => rows.map(row => row.id);
      const first = await Promise.all(['parent-b', 'missing', 'parent-a', 'parent-b'].map(read));
      expect(first.map(ids)).toEqual([
        ['b-high', 'b-low'],
        [],
        ['a-high', 'a-tie-a', 'a-tie-z', 'a-low'],
        ['b-high', 'b-low'],
      ]);
      expect(selectCount).toBe(1);

      // A physical row update and reversed batch keys must not change equal-priority ordering.
      await writer`update ${writer(spec.table)} set image_alt = 'edited' where id = 'a-tie-a'`;
      const second = await Promise.all(['parent-a', 'parent-b'].map(read));
      expect(second.map(ids)).toEqual([ids(first[2]), ids(first[0])]);
      expect(selectCount).toBe(2);

      await writer`update ${writer(spec.table)} set priority = 11 where id = 'a-low'`;
      expect(ids(await read('parent-a'))).toEqual(['a-low', 'a-high', 'a-tie-a', 'a-tie-z']);
      expect(selectCount).toBe(3);
    });
  });

  describe('영어 기능 번역의 일괄 조회', () => {
    let resolver: ProductQueryResolver;
    let featureTranslationQueries: number[];
    let failTranslation: boolean;
    let run: (locale: string) => Promise<GraphQL.ExecutionResult>;
    const products = ['batch-a', 'batch-b', 'batch-c'].map((id, index) => ({
      id,
      name: `상품 ${index}`,
      slug: id,
      logoUrl: '',
      locale: 'en',
    }));
    const expectedFeatures = (productId: string, locale = 'en') =>
      Array.from({ length: 20 }, (_, index) => ({
        id: `${productId}-${String(index).padStart(2, '0')}`,
        name: locale === 'ko' || index === 2 || index === 19 ? `기능 ${index}` : `Name ${index}`,
        summary:
          index === 0
            ? null
            : index === 1
              ? ''
              : locale === 'ko' || index === 3 || index === 4
                ? `요약 ${index}`
                : `Summary ${index}`,
        emoji: 'x',
      }));

    beforeEach(async () => {
      await writer`delete from product_features`;
      await writer`delete from translations`;
      const featureRows = [];
      const translationRows = [];
      for (const product of products) {
        for (let index = 0; index < 20; index++) {
          const id = `${product.id}-${String(index).padStart(2, '0')}`;
          const summary = index === 0 ? null : index === 1 ? '' : `요약 ${index}`;
          featureRows.push({ id, product_id: product.id, name: `기능 ${index}`, summary, emoji: 'x' });
          for (const field of ['name', 'summary']) {
            if ((field === 'name' && index === 19) || (field === 'summary' && (index === 0 || index === 3))) continue;
            const koreanValue = field === 'name' ? `기능 ${index}` : summary!;
            const sourceHash = computeSourceHash(field === 'name' && index === 2 ? '이전 원문' : koreanValue, field);
            const value =
              field === 'summary' && index === 4
                ? ''
                : field === 'name'
                  ? `Name ${index}`
                  : index === 1
                    ? ''
                    : `Summary ${index}`;
            translationRows.push({
              id: `${id}:${field}`,
              entity_type: 'ProductFeature',
              entity_id: id,
              locale: 'en',
              field,
              value,
              source_hash: sourceHash,
            });
          }
        }
      }
      await writer`insert into product_features ${writer(featureRows)}`;
      await writer`insert into translations ${writer(translationRows)}`;
      featureTranslationQueries = [];
      failTranslation = false;
      const observedDb = drizzle(reader, {
        logger: {
          logQuery: (query, params) => {
            if (query.includes('from "translations"') && params.includes('ProductFeature')) {
              featureTranslationQueries.push(params.length);
              if (failTranslation) throw new Error('synthetic translation read failure');
            }
          },
        },
      });
      const unused = undefined!;
      resolver = new ProductQueryResolver(
        { execute: async () => products } as never,
        unused,
        unused,
        unused,
        unused,
        unused,
        unused,
        unused,
        unused,
        new GetProductFeatures(new PostgresqlProductFeatureRepository(observedDb)),
        unused,
        unused,
        unused,
        unused,
        unused,
        new TranslationService(new PostgresqlTranslationRepository(observedDb)),
        unused,
        unused
      );
      const schema = buildSchemaSync({
        resolvers: [ProductQueryResolver],
        authChecker: () => true,
        container: { get: () => resolver },
      });
      run = async locale => {
        const result = await graphql({
          schema,
          source: `{
          recentProducts(first: 3, locale: "${locale}") { id features { id name summary emoji } }
        }`,
        });
        if (result.data) {
          const rows = result.data.recentProducts as Array<{
            features: Array<{ id: string }>;
          }>;
          rows.forEach(row => row.features.sort((a, b) => a.id.localeCompare(b.id)));
        }
        return result;
      };
    });

    it('20개 기능은 번역 SQL 1회로 읽고 최신·누락·오래된 hash·빈 요약을 보존한다', async () => {
      const features = await resolver.features(products[0]);
      expect(
        features
          .map(({ id, name, summary, emoji }) => ({ id, name, summary: summary ?? null, emoji }))
          .sort((a, b) => a.id.localeCompare(b.id))
      ).toEqual(expectedFeatures('batch-a'));
      expect(featureTranslationQueries).toHaveLength(1);
    });

    it('실제 GraphQL operation의 여러 상품은 기능 필드를 100개 이하 SQL batch로 합친다', async () => {
      const result = await run('en');
      expect(result.errors).toBeUndefined();
      expect(result.data?.recentProducts).toEqual(
        products.map(product => ({
          id: product.id,
          features: expectedFeatures(product.id),
        }))
      );
      expect(featureTranslationQueries).toHaveLength(2);
      expect(featureTranslationQueries.every(parameterCount => parameterCount <= 400)).toBe(true);
    });

    it('한국어와 빈 기능 목록은 번역 SQL을 실행하지 않는다', async () => {
      const result = await run('ko');
      expect(result.errors).toBeUndefined();
      expect(result.data?.recentProducts).toEqual(
        products.map(product => ({
          id: product.id,
          features: expectedFeatures(product.id, 'ko'),
        }))
      );
      expect(await resolver.features({ ...products[0], id: 'absent' })).toEqual([]);
      expect(featureTranslationQueries).toHaveLength(0);
    });

    it('같은 인스턴스의 다음 요청은 번역 수정·삭제·원문 변경을 다시 읽는다', async () => {
      expect((await resolver.features(products[0])).find(feature => feature.id === 'batch-a-05')?.name).toBe('Name 5');
      await writer`update translations set value = 'Updated name' where entity_id = 'batch-a-05' and field = 'name'`;
      await writer`delete from translations where entity_id = 'batch-a-06' and field = 'name'`;
      await writer`update product_features set name = '바뀐 원문' where id = 'batch-a-07'`;
      const features = await resolver.features(products[0]);
      expect(features.find(feature => feature.id === 'batch-a-05')?.name).toBe('Updated name');
      expect(features.find(feature => feature.id === 'batch-a-06')?.name).toBe('기능 6');
      expect(features.find(feature => feature.id === 'batch-a-07')?.name).toBe('바뀐 원문');
      expect(featureTranslationQueries).toHaveLength(2);
    });

    it('번역 SQL 장애는 전체 항목의 원문으로 fallback하고 다음 요청에서 복구한다', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        failTranslation = true;
        const failed = await run('en');
        expect(failed.errors).toBeUndefined();
        expect(failed.data?.recentProducts).toEqual(
          products.map(product => ({
            id: product.id,
            features: expectedFeatures(product.id, 'ko'),
          }))
        );
        failTranslation = false;
        const recovered = await run('en');
        expect(recovered.errors).toBeUndefined();
        expect(recovered.data?.recentProducts).toEqual(
          products.map(product => ({
            id: product.id,
            features: expectedFeatures(product.id),
          }))
        );
        expect(log).toHaveBeenCalled();
      } finally {
        log.mockRestore();
      }
    });

    it('같은 tick의 타입·언어·필드를 구분하고 중복 키와 없는 번역을 올바르게 반환한다', async () => {
      await writer`insert into translations (id, entity_type, entity_id, locale, field, value) values
        ('other-type', 'Product', 'batch-a-05', 'en', 'name', 'Product name'),
        ('other-locale', 'ProductFeature', 'batch-a-05', 'fr', 'name', 'Nom')`;
      const repository = new PostgresqlTranslationRepository(db);
      const requests = [
        {
          entityType: 'ProductFeature',
          locale: 'en',
          entities: [
            { entityId: 'batch-a-05', field: 'name' },
            { entityId: 'batch-a-05', field: 'summary' },
            { entityId: 'batch-a-05', field: 'name' },
            { entityId: 'absent', field: 'name' },
          ],
        },
        { entityType: 'Product', locale: 'en', entities: [{ entityId: 'batch-a-05', field: 'name' }] },
        { entityType: 'ProductFeature', locale: 'fr', entities: [{ entityId: 'batch-a-05', field: 'name' }] },
      ];
      const results = await Promise.all(requests.map(request => repository.findMany(request)));
      expect(results.map(rows => rows.map(row => row.value))).toEqual([
        ['Name 5', 'Summary 5'],
        ['Product name'],
        ['Nom'],
      ]);
      expect(selectCount).toBe(1);
      expect(await repository.findMany({ ...requests[0], entities: [] })).toEqual([]);
      expect(selectCount).toBe(1);
    });
  });

  describe('소개 작업의 현재 상품 주소 배치 조회', () => {
    const productRows = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        id: `job-product-${index}`,
        name: `Product ${index}`,
        slug: `current-product-${index}`,
        summary: 'summary',
        logo_url: '',
      }));

    beforeEach(async () => {
      await writer`delete from product_description_jobs`;
      await writer`delete from products where id like 'job-product-%'`;
    });
    afterAll(async () => {
      await writer`delete from product_description_jobs`;
      await writer`delete from products where id like 'job-product-%'`;
    });

    async function fixture(count: number, shared = false) {
      const rows = productRows(shared ? 1 : count);
      await writer`insert into products ${writer(rows)}`;
      const jobs = Array.from({ length: count }, (_, index) => ({
        id: `slug-job-${String(index).padStart(3, '0')}`,
        product_id: rows[shared ? 0 : count - index - 1].id,
        status: 'completed',
        created_at: new Date(Date.parse('2026-10-01T00:00:00Z') + index * 1000).toISOString(),
      }));
      await writer`insert into product_description_jobs ${writer(jobs)}`;
      const getProduct = new GetProduct(new PostgresqlProductRepository(db));
      const service = new ProductDescriptionJobService(
        getProduct,
        {} as never,
        new PostgresqlProductDescriptionJobRepository(db),
        {} as never
      );
      const resolver = new ProductDescriptionQueryResolver(service, {} as never, getProduct);
      const schema = buildSchemaSync({
        resolvers: [ProductDescriptionQueryResolver],
        container: { get: () => resolver },
        authChecker: ({ context }) => context.admin === true,
      });
      const read = () =>
        execute<GetProductDescriptionJobsOnAdminQuery>({
          schema,
          document: GetProductDescriptionJobsOnAdminDocument,
          variableValues: { first: count },
          contextValue: { admin: true },
        });
      return { schema, read, jobs, rows };
    }

    it.each([
      [100, true, 1],
      [100, false, 1],
    ] as const)('%i건의 작업(shared=%s)은 상품 SQL %i회로 주소와 순서를 보존한다', async (count, shared, batches) => {
      const { read, jobs, rows } = await fixture(count, shared);
      const result = await read();
      expect(result.errors).toBeUndefined();
      const byId = new Map(rows.map(row => [row.id, row.slug]));
      expect(result.data?.productDescriptionJobPage.jobs).toEqual(
        [...jobs].reverse().map(job =>
          expect.objectContaining({
            id: job.id,
            productId: job.product_id,
            productSlug: byId.get(job.product_id),
          })
        )
      );
      // One job-list SELECT plus bounded product batches, including repeated IDs.
      expect(selectCount).toBe(1 + batches);
    });

    it('대형 후보 100건의 관리자 목록은 본문을 읽지 않고 표시값·필터·페이지를 유지한다', async () => {
      const { read, jobs } = await fixture(100);
      await writer`update product_description_jobs set
        candidate_document = repeat('document-' || id, 1000),
        candidate_html = repeat('<p>' || id || '</p>', 1000),
        message = 'done-' || id, writer_model = 'writer', reviewer_model = 'reviewer'`;
      const result = await read();
      expect(result.errors).toBeUndefined();
      expect(result.data?.productDescriptionJobPage.jobs).toEqual(
        [...jobs].reverse().map(job =>
          expect.objectContaining({
            id: job.id,
            status: 'completed',
            message: `done-${job.id}`,
            error: null,
            writerModel: 'writer',
            reviewerModel: 'reviewer',
            createdAt: job.created_at,
          })
        )
      );
      const listQuery = selectQueries.find(query => query.includes('from "product_description_jobs"'))!;
      expect(listQuery).not.toContain('"candidate_document"');
      expect(listQuery).not.toContain('"candidate_html"');
      expect(selectCount).toBe(2);
      const repository = new PostgresqlProductDescriptionJobRepository(db);
      const summaries = await repository.findJobs({ limit: 100 });
      const summaryBytes = Buffer.byteLength(JSON.stringify(summaries));
      const [stored] =
        await writer`select sum(octet_length(candidate_document) + octet_length(candidate_html))::int as bytes from product_description_jobs`;
      expect(stored.bytes).toBe(4000000);
      expect(summaryBytes).toBeLessThan(100000);
      console.info({ storedCandidateBytes: stored.bytes, summaryBytes });
      const page = await repository.findJobs({ status: 'completed', limit: 3, offset: 2 });
      expect(page.map(job => job.id)).toEqual(['slug-job-097', 'slug-job-096', 'slug-job-095']);
      expect(page.every(job => !('candidateDocument' in job) && !('candidateHtml' in job))).toBe(true);
      expect(JSON.stringify(page).length).toBeLessThan(5000);
      expect(await repository.findJobs({ status: 'failed', limit: 3 })).toEqual([]);
    });

    it('선택한 후보 HTML은 alias·fragment에서도 100건을 한 SQL로 읽고 다음 요청의 변경을 반영한다', async () => {
      const { schema, jobs } = await fixture(100);
      await writer`update product_description_jobs set
        candidate_document = repeat('document-' || id, 1000),
        candidate_html = repeat('<p>' || id || '</p>', 1000)`;
      const read = (include = true) =>
        graphql({
          schema,
          source: `query($include: Boolean!) {
          productDescriptionJobs(limit: 100) { id ...Candidate }
        } fragment Candidate on ProductDescriptionJob { html: candidateHtml @include(if: $include) }`,
          variableValues: { include },
          contextValue: { admin: true },
        });
      const skipped = await read(false);
      expect(skipped.errors).toBeUndefined();
      expect(selectCount).toBe(1);
      expect(selectQueries.every(query => !query.includes('"candidate_html"'))).toBe(true);
      selectQueries = [];
      selectCount = 0;
      const selected = await read();
      expect(selected.errors).toBeUndefined();
      expect(selected.data?.productDescriptionJobs).toEqual(
        [...jobs].reverse().map(job => ({
          id: job.id,
          html: `<p>${job.id}</p>`.repeat(1000),
        }))
      );
      expect(selectCount).toBe(2);
      expect(selectQueries[1]).toMatch(/^select "id", "candidate_html"/);
      expect(selectQueries.every(query => !query.includes('"candidate_document"'))).toBe(true);
      await writer`update product_description_jobs set candidate_html = null where id = 'slug-job-099'`;
      const current = await read();
      expect(current.errors).toBeUndefined();
      expect((current.data?.productDescriptionJobs as { html: string | null }[])[0].html).toBeNull();
      expect(selectCount).toBe(4);
    });

    it('단건 후보·적용용 reader는 HTML과 문서를 온전히 보존하고 field를 다시 읽지 않는다', async () => {
      const { schema } = await fixture(1);
      const html = '<p>후보 &amp; 본문</p>'.repeat(1000);
      const document = JSON.stringify({ intro: '근거'.repeat(1000), sections: ['first', 'last'] });
      await writer`update product_description_jobs set candidate_html = ${html}, candidate_document = ${document}`;
      const result = await graphql({
        schema,
        source: '{ productDescriptionJob(id: "slug-job-000") { id candidateHtml } }',
        contextValue: { admin: true },
      });
      expect(result.errors).toBeUndefined();
      expect(result.data?.productDescriptionJob).toEqual({ id: 'slug-job-000', candidateHtml: html });
      expect(selectCount).toBe(1);
      expect(await new PostgresqlProductDescriptionJobRepository(db).findJobById('slug-job-000')).toMatchObject({
        candidateHtml: html,
        candidateDocument: document,
      });
    });

    it('후보 배치는 중복·부재와 100개 상한을 보존하고 삭제·재생성을 새로 읽는다', async () => {
      await fixture(1);
      await writer`update product_description_jobs set candidate_html = '<p>first</p>'`;
      const repository = new PostgresqlProductDescriptionJobRepository(db);
      const ids = ['slug-job-000', ...Array.from({ length: 199 }, (_, index) => `missing-${index}`), 'slug-job-000'];
      expect(await Promise.all(ids.map(id => repository.findCandidateHtmlByJobId(id)))).toEqual([
        '<p>first</p>',
        ...Array.from({ length: 199 }, () => null),
        '<p>first</p>',
      ]);
      expect(selectCount).toBe(3);
      await writer`delete from product_description_jobs where id = 'slug-job-000'`;
      expect(await repository.findCandidateHtmlByJobId('slug-job-000')).toBeNull();
      await writer`insert into product_description_jobs (id, product_id, candidate_html) values ('slug-job-000', 'job-product-0', '<p>new</p>')`;
      expect(await repository.findCandidateHtmlByJobId('slug-job-000')).toBe('<p>new</p>');
      expect(selectCount).toBe(5);
    });

    it('후보 field의 DB 오류를 null 성공으로 숨기지 않고 복구 후 다시 읽는다', async () => {
      const { schema } = await fixture(2);
      const read = () =>
        graphql({
          schema,
          source: '{ productDescriptionJobs { id candidateHtml } }',
          contextValue: { admin: true },
        });
      await writer`alter table product_description_jobs rename column candidate_html to unavailable_candidate_html`;
      try {
        const result = await read();
        expect(result.errors).toHaveLength(2);
        expect(result.errors!.map(error => (error.originalError as { code?: string })?.code)).toEqual([
          'database/read-schema-invalid',
          'database/read-schema-invalid',
        ]);
        expect(JSON.stringify(result.errors)).not.toContain('unavailable_candidate_html');
        expect(selectCount).toBe(2);
      } finally {
        await writer`alter table product_description_jobs rename column unavailable_candidate_html to candidate_html`;
      }
      await writer`update product_description_jobs set candidate_html = '<p>recovered</p>'`;
      expect((await read()).errors).toBeUndefined();
      expect(selectCount).toBe(4);
      const denied = await graphql({
        schema,
        source: '{ productDescriptionJobs { candidateHtml } }',
        contextValue: { admin: false },
      });
      expect(denied.errors).toHaveLength(1);
      expect(selectCount).toBe(4);
    });

    it('201개 ID는 최대 100개씩 나누어 읽고 중복·부재 ID의 위치를 보존한다', async () => {
      const rows = productRows(199);
      await writer`insert into products ${writer(rows)}`;
      const ids = [...rows.map(row => row.id).reverse(), 'missing-product', rows[0].id];
      const repository = new PostgresqlProductRepository(db);
      const result = await Promise.all(ids.map(id => repository.findOneById(id)));
      const byId = new Map(rows.map(row => [row.id, row.slug]));
      expect(result.map(product => product?.slug ?? null)).toEqual(ids.map(id => byId.get(id) ?? null));
      expect(selectCount).toBe(3);
    });

    it('같은 warm reader의 다음 요청은 별도 writer의 commit·rollback·삭제·재생성을 반영한다', async () => {
      const { schema, read, rows } = await fixture(1);
      expect((await read()).data?.productDescriptionJobPage.jobs).toEqual([
        expect.objectContaining({ productSlug: 'current-product-0' }),
      ]);
      await writer`update products set slug = 'renamed-product' where id = ${rows[0].id}`;
      expect((await read()).data?.productDescriptionJobPage.jobs).toEqual([
        expect.objectContaining({ productSlug: 'renamed-product' }),
      ]);
      await expect(
        writer.begin(async tx => {
          await tx`update products set slug = 'rolled-back' where id = ${rows[0].id}`;
          throw new Error('synthetic rollback');
        })
      ).rejects.toThrow('synthetic rollback');
      expect((await read()).data?.productDescriptionJobPage.jobs).toEqual([
        expect.objectContaining({ productSlug: 'renamed-product' }),
      ]);
      await writer`delete from products where id = ${rows[0].id}`;
      const missing = await read();
      expect(missing.errors).toHaveLength(1);
      expect(missing.errors![0].message).toBe('소개 후보에 연결된 제품을 찾지 못했습니다.');
      expect(missing.errors![0].path).toEqual(['productDescriptionJobPage', 'jobs', 0, 'productSlug']);
      expect(missing.data).toBeNull();
      await writer`insert into products ${writer({ ...rows[0], slug: 'restored-product' })}`;
      const restored = await read();
      expect(restored.errors).toBeUndefined();
      expect(restored.data?.productDescriptionJobPage.jobs).toEqual([
        expect.objectContaining({ productSlug: 'restored-product' }),
      ]);
      const single = await graphql({
        schema,
        source: '{ productDescriptionJob(id: "slug-job-000") { productSlug } }',
        contextValue: { admin: true },
      });
      expect(single.errors).toBeUndefined();
      expect(single.data?.productDescriptionJob).toEqual({
        productSlug: 'restored-product',
      });
      expect(selectCount).toBe(12);
    });

    it.each(['id', 'id productSlug @skip(if: true)', 'id productSlug @include(if: false)'])(
      '주소를 선택하지 않은 목록(%s)은 상품을 읽지 않는다',
      async fields => {
        const { schema } = await fixture(2);
        const result = await graphql({
          schema,
          source: `{ productDescriptionJobs { ${fields} } }`,
          contextValue: { admin: true },
        });
        expect(result.errors).toBeUndefined();
        expect(result.data?.productDescriptionJobs).toEqual([{ id: 'slug-job-001' }, { id: 'slug-job-000' }]);
        expect(selectCount).toBe(1);
      }
    );

    it('관리자가 아닌 요청은 작업과 상품 SQL 전에 거절한다', async () => {
      const { schema } = await fixture(1);
      const result = await execute({
        schema,
        document: GetProductDescriptionJobsOnAdminDocument,
        contextValue: { admin: false },
      });
      expect(result.errors).toHaveLength(1);
      expect(result.data).toBeNull();
      expect(selectCount).toBe(0);
    });
  });

  describe('상품 대표 링크의 전체 순서', () => {
    beforeEach(async () => {
      await writer`delete from product_links where product_id in ('link-parent-a', 'link-parent-b')`;
      await writer`insert into products (id, name, slug, summary, logo_url) values
        ('link-parent-a', 'Link A', 'link-parent-a', '', ''),
        ('link-parent-b', 'Link B', 'link-parent-b', '', '')`;
      for (const [id, parent, createdAt] of [
        ['a-new', 'link-parent-a', '2026-01-03'],
        ['b-tie-z', 'link-parent-b', '2026-01-01'],
        ['a-tie-z', 'link-parent-a', '2026-01-01'],
        ['b-new', 'link-parent-b', '2026-01-02'],
        ['a-tie-a', 'link-parent-a', '2026-01-01'],
        ['b-tie-a', 'link-parent-b', '2026-01-01'],
      ]) {
        await writer`insert into product_links (id, product_id, title, link, display_link, icon_url, created_at)
          values (${id}, ${parent}, ${id}, ${`https://example.com/${id}`}, ${id}, '', ${createdAt})`;
      }
      selectCount = 0;
    });

    afterEach(async () => {
      await writer`delete from product_content_sync_intents where product_id in ('link-parent-a', 'link-parent-b')`;
      await writer`delete from product_links where product_id in ('link-parent-a', 'link-parent-b')`;
      await writer`delete from products where id in ('link-parent-a', 'link-parent-b')`;
    });

    it('삽입·배치 순서와 제목·URL 수정에 관계없이 createdAt ASC·id ASC 순서를 유지한다', async () => {
      const repository = new PostgresqlProductLinkRepository(db);
      const read = (ids: string[]) => Promise.all(ids.map(id => repository.findManyByProductId(id)));
      const idsOf = (rows: { id: string }[]) => rows.map(row => row.id);
      const first = await read(['link-parent-b', 'missing', 'link-parent-a', 'link-parent-b']);
      expect(first.map(idsOf)).toEqual([
        ['b-tie-a', 'b-tie-z', 'b-new'],
        [],
        ['a-tie-a', 'a-tie-z', 'a-new'],
        ['b-tie-a', 'b-tie-z', 'b-new'],
      ]);
      expect(selectCount).toBe(1);

      await repository.updateById('a-tie-a', 'link-parent-a', link => {
        link.update({ title: 'Edited primary', link: 'https://example.com/edited' });
        return link;
      });
      await writer`update product_links set title = 'Edited secondary' where id = 'b-tie-z'`;
      selectCount = 0;
      const second = await read(['link-parent-a', 'link-parent-b']);
      expect(second.map(idsOf)).toEqual([idsOf(first[2]), idsOf(first[0])]);
      expect(second[0][0]).toMatchObject({ title: 'Edited primary', link: 'https://example.com/edited' });
      expect(selectCount).toBe(1);
    });

    it('관리자와 공개 GraphQL 조회가 같은 첫 링크만 대표로 반환한다', async () => {
      await writer`update products set published_at = '2026-01-01' where id in ('link-parent-a', 'link-parent-b')`;
      const productRepository = new PostgresqlProductRepository(db);
      const resolver = Object.assign(Object.create(ProductQueryResolver.prototype) as ProductQueryResolver, {
        getProductUseCase: new GetProduct(productRepository),
        getPublishedProductUseCase: new GetPublishedProduct(productRepository),
        getProductLinksUseCase: new GetProductLinks(new PostgresqlProductLinkRepository(db)),
      });
      const schema = buildSchemaSync({
        resolvers: [ProductQueryResolver],
        authChecker: () => true,
        container: { get: () => resolver },
      });
      const result = await graphql({
        schema,
        source: `{
          admin: tempProductBySlug(slug: "link-parent-a") { links { id role isPrimary } }
          public: productBySlug(slug: "link-parent-a", locale: "ko") { links { id role isPrimary } }
        }`,
      });
      expect(result.errors).toBeUndefined();
      const expected = {
        links: [
          { id: 'a-tie-a', role: null, isPrimary: true },
          { id: 'a-tie-z', role: null, isPrimary: false },
          { id: 'a-new', role: null, isPrimary: false },
        ],
      };
      expect(result.data).toEqual({ admin: expected, public: expected });
    });

    it('관리자에게만 역할 저장과 대표 교체를 허용하고 공개·관리자에 같은 링크를 반환한다', async () => {
      await writer`update products set published_at = '2026-01-01' where id = 'link-parent-a'`;
      const product = new PostgresqlProductRepository(db);
      const links = new PostgresqlProductLinkRepository(db);
      const getProductUseCase = new GetProduct(product);
      const resolvers = new Map([
        [
          ProductQueryResolver,
          Object.assign(Object.create(ProductQueryResolver.prototype), {
            getProductUseCase,
            getPublishedProductUseCase: new GetPublishedProduct(product),
            getProductLinksUseCase: new GetProductLinks(links),
          }),
        ],
        [
          ProductMutationResolver,
          Object.assign(Object.create(ProductMutationResolver.prototype), {
            getProductUseCase,
            addProductLinkUseCase: new AddProductLink(links),
            updateProductLinkUseCase: new UpdateProductLink(links),
          }),
        ],
      ]);
      const server = new ApolloServer({
        schema: buildSchemaSync({
          resolvers: [ProductQueryResolver, ProductMutationResolver],
          authChecker: createAuthChecker(),
          container: { get: resolver => resolvers.get(resolver) },
        }),
        formatError: (formatted, error) => formatServerError(formatted, error, false),
      });
      const run = async (query: string, variables: Record<string, unknown> = {}, roles = ['admin']) => {
        const result = await server.executeOperation(
          { query, variables },
          { contextValue: { getRoles: async () => roles } }
        );
        if (result.body.kind !== 'single') throw new Error('Expected a single GraphQL response');
        return result.body.singleResult;
      };
      const update = `mutation Link($id: String!, $input: UpdateProductLinkInput!) {
        updateProductLink(slug: "link-parent-a", id: $id, input: $input) { product { id } }
      }`;
      const reads = `{
        admin: tempProductBySlug(slug: "link-parent-a") { links { id title role isPrimary } }
        public: productBySlug(slug: "link-parent-a", locale: "en") { links { id title role isPrimary } }
      }`;
      const previousRegistrar = Container.has(ProductContentSyncRegistrarToken)
        ? Container.get(ProductContentSyncRegistrarToken)
        : undefined;
      Container.set(ProductContentSyncRegistrarToken, {
        register: registerProductContentSync,
      });
      try {
        await writer`update product_links set icon_url = 'https://example.com/a-new.svg' where id = 'a-new'`;
        const vars = {
          id: 'a-new',
          input: { role: 'documentation', makePrimary: true },
        };
        expect((await run(update, vars, [])).errors).toHaveLength(1);
        expect((await run(update, { ...vars, id: 'b-new' })).errors).toMatchObject([
          { extensions: { code: 'product/invalid-args' } },
        ]);
        expect((await run(update, { ...vars, input: { role: 'unrecognized' } })).errors).toHaveLength(1);
        expect(
          await writer`select id from product_links where product_id in ('link-parent-a', 'link-parent-b')
          and (role is not null or is_designated_primary)`
        ).toEqual([]);

        const loadIntents = () => writer`
          select l.kind, l.source_revision, p.content_revision
          from product_content_sync_intents l join products p on l.product_id = p.id
          where p.id = 'link-parent-a' order by l.source_revision`;
        const readMetadata = () =>
          writer`select title, link, display_link, icon_url from product_links where id = 'a-new'`;
        const originalMetadata = [
          {
            title: 'a-new',
            link: 'https://example.com/a-new',
            display_link: 'a-new',
            icon_url: 'https://example.com/a-new.svg',
          },
        ];
        expect((await run(update, { ...vars, input: { role: 'documentation' } })).errors).toBeUndefined();
        expect(await readMetadata()).toEqual(originalMetadata);
        expect(await loadIntents()).toEqual([{ kind: 'search', source_revision: '1', content_revision: '1' }]);
        expect((await run(update, { ...vars, input: { makePrimary: true } })).errors).toBeUndefined();
        expect(await readMetadata()).toEqual(originalMetadata);
        expect(await loadIntents()).toEqual([
          { kind: 'search', source_revision: '1', content_revision: '2' },
          { kind: 'search', source_revision: '2', content_revision: '2' },
        ]);
        expect((await run(update, vars)).errors).toBeUndefined();
        expect(
          (
            await run(update, {
              id: 'a-new',
              input: { title: '공식 홈페이지' },
            })
          ).errors
        ).toBeUndefined();
        expect(
          (
            await run(update, {
              id: 'a-tie-z',
              input: { makePrimary: true, role: 'social' },
            })
          ).errors
        ).toBeUndefined();
        const expected = {
          links: [
            { id: 'a-tie-a', title: 'a-tie-a', role: null, isPrimary: false },
            {
              id: 'a-tie-z',
              title: 'a-tie-z',
              role: 'social',
              isPrimary: true,
            },
            {
              id: 'a-new',
              title: '공식 홈페이지',
              role: 'documentation',
              isPrimary: false,
            },
          ],
        };
        const result = await run(reads);
        expect(result.errors).toBeUndefined();
        expect(result.data).toEqual({ admin: expected, public: expected });
        expect(
          await writer`select kind from product_content_sync_intents where product_id = 'link-parent-a' order by source_revision`
        ).toEqual([{ kind: 'search' }, { kind: 'search' }, { kind: 'search' }, { kind: 'search' }]);

        expect(
          (
            await run(
              `mutation AddLink($input: AddProductLinkInput!) {
              addProductLink(slug: "link-parent-a", input: $input) { product { links { title role isPrimary } } }
            }`,
              {
                input: {
                  role: 'download',
                  title: '',
                  link: 'https://example.com/download',
                  displayLink: 'example.com',
                  iconUrl: '',
                },
              }
            )
          ).data
        ).toMatchObject({
          addProductLink: {
            product: {
              links: expect.arrayContaining([{ title: '', role: 'download', isPrimary: false }]),
            },
          },
        });
      } finally {
        await server.stop();
        if (previousRegistrar) Container.set(ProductContentSyncRegistrarToken, previousRegistrar);
        else Container.remove(ProductContentSyncRegistrarToken);
      }
    });

    it('서로 다른 요청이 대표를 바꿔도 대표는 하나이며 동기화 실패 시 기존 대표와 역할을 보존한다', async () => {
      await writer`update product_links set is_designated_primary = true where id = 'b-new'`;
      const writeLink = new UpdateProductLink(new PostgresqlProductLinkRepository(drizzle(writer)));
      const readLink = new UpdateProductLink(new PostgresqlProductLinkRepository(db));
      await Promise.all([
        writeLink.execute({
          productId: 'link-parent-a',
          linkId: 'a-new',
          makePrimary: true,
        }),
        readLink.execute({
          productId: 'link-parent-a',
          linkId: 'a-tie-z',
          makePrimary: true,
        }),
      ]);
      const readRows = () => writer`select id, role, is_designated_primary from product_links
        where product_id in ('link-parent-a', 'link-parent-b') order by id`;
      const rows = await readRows();
      expect(rows).toHaveLength(6);
      const designated = rows.filter(row => row.is_designated_primary);
      expect(designated).toContainEqual({ id: 'b-new', role: null, is_designated_primary: true });
      const designatedA = designated.filter(row => row.id !== 'b-new');
      expect(designatedA).toHaveLength(1);
      expect(['a-new', 'a-tie-z']).toContain(designatedA[0].id);
      await expect(
        writer`update product_links set is_designated_primary = true where id = 'a-tie-a'`
      ).rejects.toMatchObject({ code: '23505' });

      const [before] = await writer`update products set published_at = '2026-01-01'
        where id = 'link-parent-a' returning content_revision`;
      const previousRegistrar = Container.has(ProductContentSyncRegistrarToken)
        ? Container.get(ProductContentSyncRegistrarToken)
        : undefined;
      Container.set(ProductContentSyncRegistrarToken, {
        register: async (tx, input) => {
          await registerProductContentSync(tx, input);
          throw new Error('fixture registration failure');
        },
      });
      try {
        await expect(
          readLink.execute({
            productId: 'link-parent-a',
            linkId: 'a-tie-a',
            makePrimary: true,
            role: 'official',
          })
        ).rejects.toThrow('fixture registration failure');
        expect(await readRows()).toEqual(rows);
        expect(await writer`select content_revision from products where id = 'link-parent-a'`).toEqual([before]);
        expect(await writer`select id from product_content_sync_intents where product_id = 'link-parent-a'`).toEqual(
          []
        );
      } finally {
        if (previousRegistrar) Container.set(ProductContentSyncRegistrarToken, previousRegistrar);
        else Container.remove(ProductContentSyncRegistrarToken);
      }
    });
  });

  it('공개 서비스의 역할별 링크를 페이지로 읽고 삭제·역할 변경·공개 중지를 다음 요청에 반영한다', async () => {
    const ids = ['action-public', 'action-pause', 'action-draft', 'action-home'];
    const resolver = Object.assign(Object.create(ProductQueryResolver.prototype) as ProductQueryResolver, {
      getProductLinksUseCase: new GetProductLinks(new PostgresqlProductLinkRepository(db)),
      translationService: new TranslationService(new PostgresqlTranslationRepository(db)),
    });
    const server = new ApolloServer({
      schema: buildSchemaSync({
        resolvers: [ProductQueryResolver],
        authChecker: createAuthChecker(),
        container: { get: () => resolver },
      }),
      formatError: (formatted, error) => formatServerError(formatted, error, false),
    });
    const query = `query ($role: ProductLinkRole!, $first: Int!, $after: ID, $locale: String!) {
      productActionLinks(role: $role, first: $first, after: $after, locale: $locale) {
        links { id productName title url }
        nextAfter
      }
    }`;
    const read = async (role: string, first = 20, after?: string, locale = 'ko') => {
      const result = await server.executeOperation({ query, variables: { role, first, after, locale } });
      if (result.body.kind !== 'single') throw new Error('Expected a single GraphQL response');
      expect(result.body.singleResult.errors).toBeUndefined();
      return result.body.singleResult.data?.productActionLinks;
    };
    try {
      await writer`insert into products (id, name, slug, summary, logo_url, published_at)
        select id, id, id, '', '', case when id = 'action-draft' then null else '2025-01-01'::timestamp end
        from unnest(${ids}::text[]) as items(id)`;
      await writer`insert into translations (id, entity_type, entity_id, locale, field, value, source_hash)
        values ('action-name-en', 'Product', 'action-public', 'en', 'name', 'Draft Studio',
          ${computeSourceHash('action-public', 'name')})`;
      await writer`insert into product_links (id, product_id, title, link, role, display_link, icon_url) values
        ('action-90', 'action-draft', 'Draft', 'https://draft.example/', 'documentation', '', ''),
        ('action-85', 'action-public', 'User info', 'https://account@docs.example/', 'documentation', '', ''),
        ('action-80', 'action-public', 'Invalid', 'https://', 'documentation', '', ''),
        ('action-70', 'action-public', 'API', 'https://docs.example/api?q=one#start', 'documentation', '', ''),
        ('action-60', 'action-public', 'SDK', 'https://docs.example/sdk', 'documentation', '', ''),
        ('action-50', 'action-pause', 'Guide', 'https://guide.example/', 'documentation', '', ''),
        ('action-40', 'action-public', 'Desktop', 'https://files.example/desktop', 'download', '', ''),
        ('action-30', 'action-home', 'Home', 'https://home.example/', 'official', '', ''),
        ('action-20', 'action-home', 'Legacy', 'https://legacy.example/', null, '', '')`;

      expect(await read('documentation', 2)).toEqual({
        links: [
          { id: 'action-70', productName: 'action-public', title: 'API', url: 'https://docs.example/api?q=one#start' },
          { id: 'action-60', productName: 'action-public', title: 'SDK', url: 'https://docs.example/sdk' },
        ],
        nextAfter: 'action-60',
      });
      expect(await read('documentation', 2, 'action-60')).toEqual({
        links: [{ id: 'action-50', productName: 'action-pause', title: 'Guide', url: 'https://guide.example/' }],
        nextAfter: null,
      });
      expect(await read('download')).toEqual({
        links: [
          { id: 'action-40', productName: 'action-public', title: 'Desktop', url: 'https://files.example/desktop' },
        ],
        nextAfter: null,
      });

      expect(await read('documentation', 3, undefined, 'en')).toMatchObject({
        links: [
          { id: 'action-70', productName: 'Draft Studio' },
          { id: 'action-60', productName: 'Draft Studio' },
          { id: 'action-50', productName: 'action-pause' },
        ],
      });

      await writer`delete from product_links where id = 'action-60'`;
      await writer`update product_links set role = 'download' where id = 'action-70'`;
      await writer`update products set visibility_paused = true where id = 'action-pause'`;
      expect(await read('documentation')).toEqual({ links: [], nextAfter: null });
      expect(await read('download')).toMatchObject({ links: [{ id: 'action-70' }, { id: 'action-40' }] });
      const unsupported = await server.executeOperation({
        query,
        variables: { role: 'official', first: 20, locale: 'ko' },
      });
      expect(unsupported.body).toMatchObject({
        singleResult: { errors: [{ extensions: { code: 'product/invalid-args' } }] },
      });
    } finally {
      await writer`delete from translations where id = 'action-name-en'`;
      await writer`delete from product_links where product_id = any(${ids}::text[])`;
      await writer`delete from products where id = any(${ids}::text[])`;
      await server.stop();
    }
  });

  describe('랭킹 후보의 실제 투표 수', () => {
    it('최근 7일 공개 랭킹은 투표 시각과 공개 상태로 집계하고 동률을 안정적으로 정렬한다', async () => {
      const ids = ['week-a', 'week-b', 'week-top', 'week-old', 'week-paused', 'week-draft'];
      const ranking = new PostgresqlRecentProductVotes(db);
      const repository = new PostgresqlProductRepository(db);
      const clock = {
        now: () => new Date('2026-11-08T08:30:00.000Z'),
        nowMilliseconds: () => Date.parse('2026-11-08T08:30:00.000Z'),
      };
      const resolver = Object.assign(Object.create(ProductQueryResolver.prototype) as ProductQueryResolver, {
        getRecentlyVotedProductsUseCase: new GetRecentlyVotedProducts(ranking, clock),
        getRankedProductsUseCase: new GetRankedProducts(new PostgresqlVoteRepository(db), repository, clock),
      });
      const server = new ApolloServer({
        schema: buildSchemaSync({
          resolvers: [ProductQueryResolver],
          authChecker: createAuthChecker(),
          container: { get: () => resolver },
        }),
        formatError: (formatted, error) => formatServerError(formatted, error, false),
        allowBatchedHttpRequests: true,
      });
      const query = `query ($first: Int!) {
        recentlyVotedProducts(first: $first) {
          startsAt endsAt entries { voteCount product { id } }
        }
      }`;
      const read = async (first = 30) => {
        const result = await server.executeOperation({ query, variables: { first } });
        if (result.body.kind !== 'single') throw new Error('Expected a single GraphQL response');
        expect(result.body.singleResult.errors).toBeUndefined();
        return result.body.singleResult.data?.recentlyVotedProducts;
      };
      const readBatch = async (): Promise<unknown> => {
        const result = await server.executeHTTPGraphQLRequest({
          context: async () =>
            createGraphQLContext({
              requestId: 'fixture',
              authToken: undefined,
              getAccountUseCase: { execute: vi.fn() } as never,
            }),
          httpGraphQLRequest: {
            method: 'POST',
            headers: new HeaderMap([['content-type', 'application/json']]),
            search: '',
            body: [
              {
                query: `{
                  top: recentlyVotedProducts(first: 1) { entries { voteCount } }
                  topTwo: recentlyVotedProducts(first: 2) { entries { voteCount } }
                }`,
              },
              { query: '{ recentlyVotedProducts(first: 3) { entries { voteCount } } }' },
            ],
          },
        });
        if (result.body.kind !== 'complete') throw new Error('Expected a complete HTTP batch response');
        expect(result.status ?? 200).toBe(200);
        return JSON.parse(result.body.string);
      };
      try {
        await writer`set time zone 'Asia/Seoul'`;
        await reader`set time zone 'Asia/Seoul'`;
        await writer`insert into products (id, name, slug, summary, logo_url, published_at, visibility_paused)
          select id, id, id, '', '', case when id = 'week-draft' then null else '2025-01-01'::timestamp end,
            id = 'week-paused' from unnest(${ids}::text[]) as items(id)`;
        await writer`insert into votes (id, target_id, count) values ('week-total-old', 'week-old', 100)`;
        await writer`insert into vote_records (id, target_id, voter_ip_hash, created_at) values
          ('week-vote-1', 'week-top', '1', '2026-11-01 08:30:00.000000'),
          ('week-vote-2', 'week-top', '2', '2026-11-08 08:29:59.999999'),
          ('week-vote-3', 'week-top', '3', '2026-11-04 00:00:00'),
          ('week-vote-4', 'week-old', '1', '2026-11-01 08:29:59.999999'),
          ('week-vote-5', 'week-old', '2', '2026-11-08 08:30:00.000000'),
          ('week-vote-6', 'week-b', '1', '2026-11-05 00:00:00'),
          ('week-vote-7', 'week-a', '1', '2026-11-05 00:00:00'),
          ('week-vote-8', 'week-draft', '1', '2026-11-05 00:00:00'),
          ('week-vote-9', 'week-missing', '1', '2026-11-05 00:00:00')`;
        await writer`insert into vote_records (id, target_id, voter_ip_hash, created_at)
          select 'week-vote-paused-' || n, 'week-paused', n::text, '2026-11-05 00:00:00'
          from generate_series(1, 4) as n`;
        await writer`update vote_records set created_at = (created_at at time zone 'UTC')::timestamp
          where id like 'week-vote-%'`;

        const baselineRanks = await server.executeOperation({ query: '{ rankedProducts(first: 1) { id } }' });
        expect(baselineRanks.body).toMatchObject({ singleResult: { data: { rankedProducts: [{ id: 'week-old' }] } } });
        expect(await read()).toEqual({
          startsAt: '2026-11-01T08:30:00.000Z',
          endsAt: '2026-11-08T08:30:00.000Z',
          entries: [
            { voteCount: 3, product: { id: 'week-top' } },
            { voteCount: 1, product: { id: 'week-a' } },
            { voteCount: 1, product: { id: 'week-b' } },
          ],
        });
        expect(await read(1)).toMatchObject({ entries: [{ voteCount: 3, product: { id: 'week-top' } }] });
        const invalidLimit = await server.executeOperation({ query, variables: { first: 101 } });
        expect(invalidLimit.body).toMatchObject({
          singleResult: { errors: [{ message: '최근 추천 순위는 한 번에 1~100개까지 조회할 수 있습니다.' }] },
        });
        const findTop = ranking.findTop.bind(ranking);
        const publicationChange = vi.spyOn(ranking, 'findTop').mockImplementationOnce(async (...args) => {
          const entries = await findTop(...args);
          await writer`update products set visibility_paused = true where id = 'week-top'`;
          return entries;
        });
        expect(await read(1)).toMatchObject({ entries: [{ voteCount: 3, product: { id: 'week-top' } }] });
        expect(await read(1)).toMatchObject({ entries: [{ voteCount: 1, product: { id: 'week-a' } }] });
        await writer`update products set visibility_paused = false where id = 'week-top'`;
        publicationChange.mockRestore();

        const aggregation = vi.spyOn(ranking, 'findTop');
        expect(await readBatch()).toEqual([
          { data: { top: { entries: [{ voteCount: 3 }] }, topTwo: { entries: [{ voteCount: 3 }, { voteCount: 1 }] } } },
          { data: { recentlyVotedProducts: { entries: [{ voteCount: 3 }, { voteCount: 1 }, { voteCount: 1 }] } } },
        ]);
        expect(aggregation).toHaveBeenCalledTimes(1);

        await writer`update products set visibility_paused = true where id in ('week-top', 'week-a', 'week-b')`;
        expect(await readBatch()).toEqual([
          { data: { top: { entries: [] }, topTwo: { entries: [] } } },
          { data: { recentlyVotedProducts: { entries: [] } } },
        ]);
        expect(aggregation).toHaveBeenCalledTimes(2);
      } finally {
        await server.stop();
        await reader`reset time zone`;
        await writer`reset time zone`;
        await writer`delete from vote_records where id like 'week-vote-%'`;
        await writer`delete from votes where id = 'week-total-old'`;
        await writer`delete from products where id = any(${ids}::text[])`;
      }
    });

    it('검색 색인을 바꾸지 않아도 다음 재정렬은 별도 연결의 투표 변경·삭제를 한 SQL로 읽는다', async () => {
      await writer`delete from votes`;
      await writer`insert into votes (id, target_id, count) values
        ('search-vote-a', 'search-a', 40), ('search-vote-b', 'search-b', 11),
        ('search-vote-outside', 'outside', 99999)`;
      const now = new Date('2026-01-04T00:00:00Z');
      const candidates = ['a', 'b', 'missing'].map(
        (id, index) =>
          new SearchableProduct({
            id: `search-${id}`,
            slug: `search-${id}`,
            name: id,
            summary: id,
            searchScore: 5,
            votes: [900, 0, 9999][index],
            publishedAt: now,
            sourceRevision: '7',
          })
      );
      const search = {
        index: vi.fn(),
        searchProduct: vi.fn().mockResolvedValue(candidates),
      };
      const useCase = new SearchProduct(
        search,
        new PostgresqlVoteRepository(db),
        { readActive: async () => ({ revision: 1, terms: [] }) },
        new SearchRanker({
          now: () => now,
          nowMilliseconds: () => now.getTime(),
        })
      );
      try {
        expect((await useCase.execute({ query: 'fixture', limit: 2 })).map(p => [p.id, p.votes])).toEqual([
          ['search-a', 40],
          ['search-b', 11],
        ]);
        expect(selectCount).toBe(1);
        await writer`update votes set count = 71 where target_id = 'search-b'`;
        await writer`delete from votes where target_id = 'search-a'`;
        expect((await useCase.execute({ query: 'fixture', limit: 3 })).map(p => [p.id, p.votes])).toEqual([
          ['search-b', 71],
          ['search-a', 0],
          ['search-missing', 0],
        ]);
        expect(selectCount).toBe(2);
        expect(search.index).not.toHaveBeenCalled();
        expect(candidates.map(p => [p.votes, p.searchScore, p.sourceRevision])).toEqual([
          [900, 5, '7'],
          [0, 5, '7'],
          [9999, 5, '7'],
        ]);
      } finally {
        await writer`delete from votes`;
      }
    });

    it('요청한 ID만 한 번에 읽고 별도 연결이 수정·삭제한 투표도 다음 조회에 반영한다', async () => {
      await writer`delete from votes`;
      await writer`insert into votes (id, target_id, count) values
        ('ranking-vote-a', 'ranking-a', 7), ('ranking-vote-b', 'ranking-b', 23),
        ('ranking-vote-outside', 'outside', 999)`;
      const repository = new PostgresqlVoteRepository(db);
      const ids = ['ranking-b', 'missing', 'ranking-a', 'ranking-b'];
      const counts = async () =>
        (await repository.findByTargetIds(ids))
          .map(row => [row.targetId, row.count])
          .sort(([left], [right]) => String(left).localeCompare(String(right)));
      expect(await counts()).toEqual([
        ['ranking-a', 7],
        ['ranking-b', 23],
      ]);
      expect(selectCount).toBe(1);
      await writer`update votes set count = 41 where target_id = 'ranking-a'`;
      await writer`delete from votes where target_id = 'ranking-b'`;
      expect(await counts()).toEqual([['ranking-a', 41]]);
      expect(selectCount).toBe(2);
      expect(await repository.findByTargetIds([])).toEqual([]);
      expect(selectCount).toBe(2);
    });

    it('실제 상품·투표 저장소에서 최신 저득표 상품을 평가하고 새 투표를 캐시 점수에 반영한다', async () => {
      await writer`delete from votes`;
      await writer`insert into products (id, name, slug, summary, logo_url, published_at) values
        ('ranking-old', 'Older', 'ranking-old', 'summary', '', '2026-01-01T00:00:00'),
        ('ranking-recent', 'Recent', 'ranking-recent', 'summary', '', '2026-01-03T22:00:00'),
        ('ranking-zero', 'Zero', 'ranking-zero', 'summary', '', '2026-01-03T23:00:00'),
        ('ranking-hidden', 'Hidden', 'ranking-hidden', 'summary', '', null)`;
      try {
        await writer`insert into votes (id, target_id, count) values
          ('ranking-vote-old', 'ranking-old', 100), ('ranking-vote-recent', 'ranking-recent', 5),
          ('ranking-vote-hidden', 'ranking-hidden', 1000)`;
        const voteRepository = new PostgresqlVoteRepository(db);
        const batch = vi.spyOn(voteRepository, 'findByTargetIds');
        const now = new Date('2026-01-04T00:00:00Z');
        const ranking = new GetRankedProducts(voteRepository, new PostgresqlProductRepository(db), {
          now: () => now,
          nowMilliseconds: () => now.getTime(),
        });
        expect((await ranking.execute({ limit: 2 })).map(product => product.id)).toEqual([
          'ranking-recent',
          'ranking-old',
        ]);
        expect(batch).toHaveBeenCalledExactlyOnceWith(['ranking-old', 'ranking-recent', 'ranking-zero']);
        await writer`update votes set count = 0 where target_id = 'ranking-recent'`;
        expect((await ranking.execute({ limit: 2 })).map(product => product.id)).toEqual([
          'ranking-old',
          'ranking-zero',
        ]);
        expect(batch).toHaveBeenCalledTimes(2);

        const wholeRowReads: unknown[][] = [];
        const logged = drizzle(writer, {
          logger: {
            logQuery: (query, params) => {
              if (query.includes('"description"')) wholeRowReads.push(params);
            },
          },
        });
        const shortRanking = new GetRankedProducts(voteRepository, new PostgresqlProductRepository(logged), {
          now: () => now,
          nowMilliseconds: () => now.getTime(),
        });
        expect((await shortRanking.execute({ limit: 1 })).map(product => product.id)).toEqual(['ranking-old']);
        expect(wholeRowReads).toEqual([['ranking-old', false]]);

        batch.mockImplementationOnce(async ids => {
          await writer`update products set visibility_paused = true where id = 'ranking-old'`;
          return new PostgresqlVoteRepository(db).findByTargetIds(ids);
        });
        expect((await shortRanking.execute({ limit: 2 })).map(product => product.id)).toEqual(['ranking-zero']);
      } finally {
        await writer`delete from products where id in ('ranking-old', 'ranking-recent', 'ranking-zero', 'ranking-hidden')`;
        await writer`delete from votes`;
      }
    });
  });

  describe('등록 이름이 같은 공개 서비스 조회', () => {
    const rows = [
      { slug: 'registered-naver', name: '네이버 (Naver)', previous: [] },
      { slug: 'registered-map', name: '네이버 지도 (Naver Map)', previous: ['지도'] },
      { slug: 'registered-spaced', name: '네이버지도', previous: ['Old  Map (올드 맵)'] },
      { slug: 'registered-nfd', name: '한글 이름'.normalize('NFD'), previous: ['옛 이름'.normalize('NFD')] },
      { slug: 'registered-nbsp', name: 'Wide\u00a0Space\u3000Name', previous: [] },
      { slug: 'naver', name: '초록 검색', previous: [] },
      { slug: 'registered-wildcard', name: '100%_\\', previous: [] },
    ];
    const queries = ['네이버', 'NAVER', 'naver map', 'navermap', '네이버 지도', '네이버지도', '네이버 지도 (naver map)']
      .concat(['지도', '올드맵', 'old map', '한글이름', '옛 이름', 'widespace name', 'na ver', '네이', '%', '100%_\\'])
      .concat(['네이버 (', 'map', '없는 이름']);
    const read = async (query: string, limit = 20) =>
      (await new PostgresqlProductRepository(db).findPublishedByRegisteredName(query, limit)).map(({ slug }) => slug);

    beforeAll(async () => {
      for (const { slug, name, previous } of rows)
        await writer`insert into products (id, name, slug, summary, logo_url, published_at, previous_names)
          values (${slug}, ${name}, ${slug}, '', '', '2026-01-01', ${JSON.stringify(previous)}::text::json)`;
      await writer`insert into products (id, name, slug, summary, logo_url, published_at, visibility_paused) values
        ('registered-draft', '네이버', 'registered-draft', '', '', null, false),
        ('registered-paused', '네이버', 'registered-paused', '', '', '2026-01-01', true)`;
    });
    afterAll(async () => {
      await writer`delete from products where id = 'naver' or id like 'registered-%'`;
    });

    it.each(queries)('화면이 이름의 일치를 가리는 규칙과 같은 서비스를 고른다: %s', async query => {
      const expected = rows.filter(row => matchRegisteredName([row.slug, row.name, ...row.previous], query) > 0);
      expect((await read(query)).sort()).toEqual(expected.map(row => row.slug).sort());
    });

    it('개수를 줄이면 띄어쓰기까지 같은 이름을 남긴다', async () => {
      expect(await read('네이버 지도', 1)).toEqual(['registered-map']);
      expect(await read('네이버지도', 1)).toEqual(['registered-spaced']);
    });
  });

  describe('Visual 조회의 rolling 24시간 중복 제외', () => {
    let first: Sql;
    let second: Sql;
    const applicationName = `visual-view-${randomUUID()}`;
    const viewerHash = 'a'.repeat(64);
    const targetId = '01K00000000000000000000479';
    const otherTargetId = '01K00000000000000000000480';
    const initialTime = Date.parse('2030-01-01T23:59:00.000Z');

    beforeAll(async () => {
      const options = {
        prepare: false,
        connection: {
          application_name: applicationName,
          statement_timeout: 5000,
          lock_timeout: 4000,
        },
      };
      first = await openFixtureConnection(options);
      second = await openFixtureConnection(options);
      await writer`insert into products (id, name, slug, summary, logo_url)
        values (${targetId}, 'Visual fixture', ${applicationName}, 'summary', 'https://example.com/logo.png')`;
      for (const id of [targetId, otherTargetId]) {
        await writer`insert into product_screenshots (id, product_id, image_url, image_alt)
          values (${id}, ${targetId}, 'https://example.com/screen.png', 'screen')`;
        await writer`insert into product_flows (id, product_id, title, platform, flow_type)
          values (${id}, ${targetId}, 'flow', 'WEB', 'OTHER')`;
      }
    });
    afterAll(async () => {
      vi.restoreAllMocks();
      await first?.end({ timeout: 5 });
      await second?.end({ timeout: 5 });
      await writer`delete from products where id = ${targetId}`;
      await writer`delete from product_screenshots where id in (${targetId}, ${otherTargetId})`;
    });

    const targets = [
      {
        kind: 'screenshot',
        record: (connection: Sql, id = targetId, hash = viewerHash) =>
          new PostgresqlProductScreenshotRepository(drizzle(connection)).insertVisualViewEvent({
            screenshotId: id,
            viewerHash: hash,
          }),
      },
      {
        kind: 'flow',
        record: (connection: Sql, id = targetId, hash = viewerHash) =>
          new PostgresqlProductFlowRepository(drizzle(connection)).insertVisualViewEvent({
            flowId: id,
            viewerHash: hash,
          }),
      },
    ];

    async function waitForBlockedRequests(count: number) {
      await vi.waitFor(
        async () => {
          const [row] = await reader`select count(*)::int as count from pg_stat_activity
            where application_name = ${applicationName} and wait_event = 'advisory'`;
          expect(row.count).toBe(count);
        },
        { timeout: 2000, interval: 10 }
      );
    }

    describe.each(targets)('$kind', target => {
      beforeEach(async () => {
        await writer`delete from visual_view_events`;
        vi.spyOn(Date, 'now').mockReturnValue(initialTime);
      });

      it('별도 연결의 동시 최초 요청은 한 건만 기록한다', async () => {
        // Hold both INSERTs after their duplicate SELECTs on the unfixed code.
        // On the fixed code the second request instead waits on the viewer/target lock.
        await writer`create or replace function visual_view_test_gate() returns trigger language plpgsql as $$
          begin perform pg_advisory_xact_lock(479, 1); return new; end $$`;
        await writer`create trigger visual_view_test_gate before insert on visual_view_events
          for each row execute function visual_view_test_gate()`;
        await writer`select pg_advisory_lock(479, 1)`;
        const requests = [target.record(first), target.record(second)];
        // Attach a rejection handler immediately, including on assertion failure.
        const settled = Promise.allSettled(requests);
        try {
          await waitForBlockedRequests(2);
        } finally {
          await writer`select pg_advisory_unlock(479, 1)`;
          await settled;
          await writer`drop trigger visual_view_test_gate on visual_view_events`;
          await writer`drop function visual_view_test_gate()`;
        }
        expect(await Promise.all(requests)).toEqual(expect.arrayContaining([true, false]));
        const events = await writer`select viewer_hash, screenshot_id, flow_id from visual_view_events`;
        expect(events).toEqual([
          {
            viewer_hash: viewerHash,
            screenshot_id: target.kind === 'screenshot' ? targetId : null,
            flow_id: target.kind === 'flow' ? targetId : null,
          },
        ]);
      });

      it('날짜가 바뀌어도 24시간 직전과 정확한 경계는 제외하고 경계 이후 기록한다', async () => {
        expect(await target.record(first)).toBe(true);
        for (const elapsed of [2 * 60_000, 86_399_999, 86_400_000]) {
          vi.mocked(Date.now).mockReturnValue(initialTime + elapsed);
          expect(await target.record(second)).toBe(false);
        }
        vi.mocked(Date.now).mockReturnValue(initialTime + 86_400_001);
        expect(await target.record(second)).toBe(true);
        const rows = await writer`select to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS') as time
          from visual_view_events order by created_at`;
        expect(rows.map(row => row.time)).toEqual(['2030-01-01T23:59:00.000', '2030-01-02T23:59:00.001']);
      });

      it('잠금 대기 중 24시간을 지나면 잠금을 얻은 시각으로 다시 판단한다', async () => {
        await writer`create or replace function visual_view_test_gate() returns trigger language plpgsql as $$
          begin perform pg_advisory_xact_lock(479, 1); return new; end $$`;
        await writer`create trigger visual_view_test_gate before insert on visual_view_events
          for each row execute function visual_view_test_gate()`;
        await writer`select pg_advisory_lock(479, 1)`;
        const requests = [target.record(first)];
        let settled = Promise.allSettled(requests);
        try {
          await waitForBlockedRequests(1);
          requests.push(target.record(second));
          settled = Promise.allSettled(requests);
          await waitForBlockedRequests(2);
          vi.mocked(Date.now).mockReturnValue(initialTime + 86_400_001);
        } finally {
          await writer`select pg_advisory_unlock(479, 1)`;
          await settled;
          await writer`drop trigger visual_view_test_gate on visual_view_events`;
          await writer`drop function visual_view_test_gate()`;
        }
        expect(await Promise.all(requests)).toEqual([true, true]);
        const rows = await writer`select to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS') as time
          from visual_view_events order by created_at`;
        expect(rows.map(row => row.time)).toEqual(['2030-01-01T23:59:00.000', '2030-01-02T23:59:00.001']);
      });

      it('다른 viewer와 대상은 첫 기록의 commit을 기다리지 않고 독립적으로 기록한다', async () => {
        await writer`create or replace function visual_view_test_gate() returns trigger language plpgsql as $$
          begin
            if new.viewer_hash = repeat('a', 64)
              and coalesce(new.screenshot_id, new.flow_id) = '01K00000000000000000000479' then
              perform pg_advisory_xact_lock(479, 1);
            end if;
            return new;
          end $$`;
        await writer`create trigger visual_view_test_gate before insert on visual_view_events
          for each row execute function visual_view_test_gate()`;
        await writer`select pg_advisory_lock(479, 1)`;
        const pending = target.record(first);
        const settled = Promise.allSettled([pending]);
        try {
          await waitForBlockedRequests(1);
          expect(await target.record(second, targetId, 'b'.repeat(64))).toBe(true);
          expect(await target.record(second, otherTargetId)).toBe(true);
        } finally {
          await writer`select pg_advisory_unlock(479, 1)`;
          await settled;
          await writer`drop trigger visual_view_test_gate on visual_view_events`;
          await writer`drop function visual_view_test_gate()`;
        }
        expect(await pending).toBe(true);
        const [row] = await writer`select count(*)::int as count from visual_view_events`;
        expect(row.count).toBe(3);
      });

      it('INSERT 실패를 전파하고 transaction과 잠금을 정리해 재시도할 수 있다', async () => {
        await writer`create or replace function visual_view_test_failure() returns trigger language plpgsql as $$
          begin raise exception 'synthetic view insert failure'; end $$`;
        await writer`create trigger visual_view_test_failure before insert on visual_view_events
          for each row execute function visual_view_test_failure()`;
        try {
          await expect(target.record(first)).rejects.toMatchObject({
            cause: { message: 'synthetic view insert failure' },
          });
        } finally {
          await writer`drop trigger visual_view_test_failure on visual_view_events`;
          await writer`drop function visual_view_test_failure()`;
        }
        expect(await target.record(second)).toBe(true);
        const [row] = await writer`select count(*)::int as count from visual_view_events`;
        expect(row.count).toBe(1);
      });
    });

    it('같은 ID의 화면과 플로는 별도 대상이며 두 저장소의 플로 기록은 같은 정책을 사용한다', async () => {
      await writer`delete from visual_view_events`;
      vi.spyOn(Date, 'now').mockReturnValue(initialTime);
      expect(await targets[0].record(first)).toBe(true);
      expect(await targets[1].record(second)).toBe(true);
      expect(
        await new PostgresqlProductScreenshotRepository(drizzle(first)).insertVisualViewEvent({
          flowId: targetId,
          viewerHash,
        })
      ).toBe(false);
      const [row] = await writer`select count(*)::int as count from visual_view_events`;
      expect(row.count).toBe(2);
    });
  });
  it('최근 공개 상품을 같은 발행 시각과 삭제된 페이지 경계에서도 누락 없이 읽는다', async () => {
    const repository = new PostgresqlProductRepository(db);
    const resolver = Object.assign(Object.create(ProductQueryResolver.prototype) as ProductQueryResolver, {
      getRecentProductsUseCase: new GetRecentProducts(repository),
    });
    const server = new ApolloServer({
      schema: buildSchemaSync({
        resolvers: [ProductQueryResolver],
        authChecker: createAuthChecker(),
        container: { get: () => resolver },
      }),
      formatError: (formatted, error) => formatServerError(formatted, error, false),
    });
    const ids = [2, 5, 8, 11, 14, 17, 18, 3, 15, 1, 4, 6, 9, 10, 12, 16, 7, 13].map(
      id => `archive-${String(id).padStart(2, '0')}`
    );
    vi.stubEnv('CURSOR_SIGNATURE_SECRET', 'recent-product-archive-fixture');
    try {
      await writer`truncate products cascade`;
      await writer`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused)
        select id, id, id, '', '', case
          when position <= 7 then '2026-12-06 15:00:00.000003'::timestamp
          when position <= 9 then '2026-12-06 15:00:00.000002'::timestamp
          when position <= 16 then '2026-12-06 15:00:00.000001'::timestamp
          else '2026-12-06 14:59:59.999999'::timestamp end, false
        from unnest(${ids}::text[]) with ordinality as items(id, position)
        order by position desc`;
      await writer`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused) values
        ('archive-paused', 'archive-paused', 'Paused', '', '', '2026-12-08', true),
        ('archive-draft', 'archive-draft', 'Draft', '', '', null, false)`;
      const makePage = async (after?: string) => {
        const result = await server.executeOperation({
          query: `query ($after: String) {
            recentProducts(first: 8) { id }
            recentProductsPage(first: 8, after: $after) {
              products { id }
              nextCursor
            }
          }`,
          variables: { after },
        });
        if (result.body.kind !== 'single') throw new Error('Expected a single GraphQL response');
        return result.body.singleResult;
      };
      const getPage = async (after?: string) => {
        const result = await makePage(after);
        expect(result.errors).toBeUndefined();
        return result.data as {
          recentProducts: { id: string }[];
          recentProductsPage: { products: { id: string }[]; nextCursor: string | null };
        };
      };

      const { recentProducts, recentProductsPage: first } = await getPage();
      expect(first.products.map(({ id }) => id)).toEqual(ids.slice(0, 8));
      expect(first.products).toEqual(recentProducts);
      expect(first.nextCursor).toEqual(expect.any(String));

      await writer`delete from products where id = ${ids[7]!}`;
      const { recentProductsPage: second } = await getPage(first.nextCursor!);
      expect(second.products.map(({ id }) => id)).toEqual(ids.slice(8, 16));
      expect(second.nextCursor).toEqual(expect.any(String));

      const { recentProductsPage: last } = await getPage(second.nextCursor!);
      expect(last.products.map(({ id }) => id)).toEqual(ids.slice(16));
      expect(last.nextCursor).toBeNull();
      expect((await makePage('invalid')).errors?.[0]?.message).toBe('목록 커서가 올바르지 않습니다.');
    } finally {
      await server.stop();
      await writer`truncate products cascade`;
      vi.unstubAllEnvs();
    }
  });

  describe('사이트맵의 고정 ID 구간 조회', () => {
    beforeEach(async () => {
      await writer`truncate products cascade`;
      await writer`insert into products (id, slug, name, summary, logo_url, published_at) values
        ('range-90', 'range-90', 'High', '', '', now()),
        ('range-80', 'range-80', 'Upper', '', '', now()),
        ('range-70', 'range-70', 'Draft', '', '', null),
        ('range-60', 'range-60', 'Middle', '', '', now()),
        ('range-40', 'range-40', 'Lower', '', '', now()),
        ('range-20', 'range-20', 'Low', '', '', now())`;
    });
    afterEach(async () => {
      await writer`truncate products cascade`;
    });

    it('실제 GraphQL이 양끝을 포함해 읽고 발행·경계 삭제 후에도 커서로 전진한다', async () => {
      const repository = new PostgresqlProductRepository(db);
      const resolver = Object.assign(Object.create(ProductQueryResolver.prototype) as ProductQueryResolver, {
        getPublishedProductsForSitemapUseCase: new GetPublishedProductsForSitemap(repository),
      });
      const schema = buildSchemaSync({
        resolvers: [ProductQueryResolver],
        authChecker: () => true,
        container: { get: () => resolver },
      });
      const source = `query($after: String) {
        publishedProductsForSitemap(first: 2, after: $after, upperBoundId: "range-80", lowerBoundId: "range-40") { id }
      }`;
      const page = (after?: string) => graphql({ schema, source, variableValues: { after } });
      const first = await page();
      expect(first.errors).toBeUndefined();
      expect(first.data?.publishedProductsForSitemap).toEqual([{ id: 'range-80' }, { id: 'range-60' }]);
      await writer`update products set published_at = now() where id = 'range-70'`;
      const refreshed = await page();
      expect(refreshed.data?.publishedProductsForSitemap).toEqual([{ id: 'range-80' }, { id: 'range-70' }]);
      await writer`delete from products where id in ('range-80', 'range-70')`;
      const next = await page('range-70');
      expect(next.errors).toBeUndefined();
      expect(next.data?.publishedProductsForSitemap).toEqual([{ id: 'range-60' }, { id: 'range-40' }]);
      expect((await page('range-40')).data?.publishedProductsForSitemap).toEqual([]);
    });
  });

  describe('사이트맵 대안 존재 여부의 선택적 batch 조회', () => {
    const sources = Array.from({ length: 100 }, (_, index) => ({
      id: `z-source-${String(index).padStart(3, '0')}`,
      kind: index % 6,
      expected: [true, false, true, true, true, false][index % 6],
    })).reverse();
    let productRepository: PostgresqlProductRepository;
    const queries: string[] = [];
    const existenceQueries = () => queries.filter(query => query.includes('alternative_products'));
    const sitemapSource = readFileSync(resolve(__dirname, '../../service-web/app/sitemap-data.ts'), 'utf8');
    const operation = /gql`(\s*query PublishedProductsForSitemap[\s\S]*?)`/.exec(sitemapSource)![1];
    const execute = (source = operation, variableValues = { first: 100 }) => {
      const resolver = Object.assign(Object.create(ProductQueryResolver.prototype) as ProductQueryResolver, {
        getPublishedProductsForSitemapUseCase: new GetPublishedProductsForSitemap(productRepository),
        productRepository,
      });
      const schema = buildSchemaSync({
        resolvers: [ProductQueryResolver],
        authChecker: () => true,
        container: { get: () => resolver },
      });
      return graphql({ schema, source, variableValues });
    };

    beforeEach(async () => {
      await writer`truncate alternative_products, products, product_tags, tags cascade`;
      const candidates = ['manual-0', 'manual-1', 'manual-2', 'manual-3', 'manual-4', 'manual-5', 'category', 'tag'];
      const productRows = [...candidates, 'draft', ...sources.map(source => source.id)].map(id => {
        const source = sources.find(source => source.id === id);
        return {
          id,
          slug: id,
          name: id,
          summary: '',
          logo_url: '',
          published_at: id === 'draft' ? null : source ? '2025-01-01' : '2026-01-01',
          category_ids: id === 'category' || source?.kind === 3 ? '["shared"]' : '[]',
        };
      });
      const alternativeRows = sources.flatMap(source => {
        const ids =
          source.kind === 0
            ? ['manual-0']
            : source.kind === 1
              ? ['draft']
              : source.kind === 2
                ? candidates.slice(0, 6)
                : [];
        return ids.map((id, index) => ({
          id: `${source.id}-${index}`,
          product_id: source.id,
          alternative_product_id: id,
        }));
      });
      const taggedSources = sources.filter(source => source.kind === 4);
      const tags = taggedSources.map(source => ({
        id: source.id,
        name: source.id,
        type: 'feature',
      }));
      const tagRows = taggedSources.flatMap(source => [
        {
          id: `${source.id}-source`,
          product_id: source.id,
          tag_id: source.id,
        },
        {
          id: `${source.id}-candidate`,
          product_id: 'tag',
          tag_id: source.id,
        },
      ]);
      await writer.begin(async tx => {
        await tx`insert into products ${tx(productRows)}`;
        await tx`insert into tags ${tx(tags)}`;
        await tx`insert into alternative_products ${tx(alternativeRows)}`;
        await tx`insert into product_tags ${tx(tagRows)}`;
      });
      productRepository = new PostgresqlProductRepository(
        drizzle(reader, {
          logger: { logQuery: query => queries.push(query) },
        })
      );
      queries.length = 0;
    });

    afterEach(async () => {
      await writer`truncate alternative_products, products, product_tags, tags cascade`;
    });

    it('실제 PublishedProductsForSitemap의 100개 Boolean을 한 SQL로 계산하고 본문을 읽지 않는다', async () => {
      const result = await execute();
      expect(result.errors).toBeUndefined();
      expect(result.data?.publishedProductsForSitemap).toEqual(
        sources.map(source =>
          expect.objectContaining({
            id: source.id,
            hasAlternatives: source.expected,
          })
        )
      );
      expect(existenceQueries()).toHaveLength(1);
      expect(existenceQueries()[0]).not.toMatch(/description|summary|logo_url/);
      expect(queries).toHaveLength(2); // Product page and the optional existence batch.
    });

    it.each([
      'query($first: Int!) { publishedProductsForSitemap(first: $first) { id } }',
      'query($first: Int!) { publishedProductsForSitemap(first: $first) { id hasAlternatives @skip(if: true) } }',
      'query($first: Int!) { publishedProductsForSitemap(first: $first) { id hasAlternatives @include(if: false) } }',
    ])('필드를 선택하지 않으면 존재 계산 SQL을 실행하지 않는다: %s', async source => {
      const result = await execute(source);
      expect(result.errors).toBeUndefined();
      expect(result.data?.publishedProductsForSitemap).toHaveLength(100);
      expect(existenceQueries()).toHaveLength(0);
      expect(queries).toHaveLength(1);
    });

    it('중복·부재 ID의 순서를 보존하며 100개를 넘는 호출을 bounded batch로 나눈다', async () => {
      const ids = [...sources.map(source => source.id), ...sources.map(source => source.id), 'absent'];
      const result = await Promise.all(ids.map(id => productRepository.hasPublishedAlternatives(id)));
      expect(result).toEqual([
        ...sources.map(source => source.expected),
        ...sources.map(source => source.expected),
        false,
      ]);
      expect(existenceQueries()).toHaveLength(3);
    });

    it('같은 reader의 다음 요청은 공개·태그·관계 변경을 읽고 미존재·미발행·자기 참조를 구분한다', async () => {
      const read = (...ids: string[]) => Promise.all(ids.map(id => productRepository.hasPublishedAlternatives(id)));
      expect(await read('z-source-000', 'z-source-001', 'z-source-004', 'absent')).toEqual([true, false, true, false]);
      await writer`update products set published_at = null where id = 'manual-0'`;
      await writer`update products set published_at = '2026-01-01' where id = 'draft'`;
      await writer`delete from product_tags where product_id = 'tag'`;
      expect(await read('z-source-000', 'z-source-001', 'z-source-004', 'absent')).toEqual([false, true, false, false]);
      await writer`insert into alternative_products (id, product_id, alternative_product_id)
        values ('self', 'z-source-005', 'z-source-005'), ('missing-target', 'z-source-005', 'absent')`;
      expect(await read('z-source-005')).toEqual([false]);
      await writer`update products set published_at = null where id in ('z-source-000', 'z-source-003', 'z-source-004')`;
      await writer`insert into alternative_products (id, product_id, alternative_product_id)
        values ('draft-source', 'z-source-000', 'draft')`;
      expect(await read('z-source-000', 'z-source-003', 'z-source-004')).toEqual([true, false, false]);
    });

    it('최신 50개 밖의 태그 전용 후보도 대안이 있다고 판정한다', async () => {
      await writer`update products set published_at = '2020-01-01' where id = 'tag'`;
      expect(await productRepository.hasPublishedAlternatives('z-source-004')).toBe(true);
    });

    it('SQL 실패를 false로 숨기지 않고 다음 요청에서 다시 조회한다', async () => {
      let fail = true;
      const failingRepository = new PostgresqlProductRepository(
        drizzle(reader, {
          logger: {
            logQuery: () => {
              if (fail) throw new Error('synthetic read failure');
            },
          },
        })
      );
      await expect(failingRepository.hasPublishedAlternatives('z-source-000')).rejects.toThrow(
        'synthetic read failure'
      );
      fail = false;
      expect(await failingRepository.hasPublishedAlternatives('z-source-000')).toBe(true);
    });
  });
});
