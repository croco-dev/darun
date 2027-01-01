import 'reflect-metadata';

vi.mock('@darun/utils-apollo-server', async importOriginal => {
  const actual = await importOriginal<typeof ApolloServer>();
  return {
    AdminListSort: actual.AdminListSort,
    AuthRole: { Admin: 'Admin' },
    Connection: class Connection {},
    ConnectionArgs: class ConnectionArgs {},
    Cursor: actual.Cursor,
    PageInfo: class PageInfo {},
  };
});

vi.mock('typedi', () => ({
  Inject: () => () => {},
  Service: () => () => {},
  Token: class Token {},
}));

vi.mock('type-graphql', () => {
  const methodDecorator = () => (_target: object, _key: string, descriptor: PropertyDescriptor) => descriptor;
  return {
    Arg: () => () => vi.fn(),
    Args: () => methodDecorator,
    ArgsType: () => () => {},
    Authorized: methodDecorator,
    Ctx: () => () => {},
    Field: () => () => {},
    FieldResolver: methodDecorator,
    GraphQLISODateTime: class GraphQLISODateTime {},
    ID: class ID {},
    Info: () => () => {},
    InputType: () => () => {},
    Int: class Int {},
    Mutation: methodDecorator,
    ObjectType: () => () => {},
    Query: methodDecorator,
    registerEnumType: () => {},
    Resolver: () => () => {},
    Root: () => () => {},
  };
});

import { GetCompany, type CompanyRepository } from '@darun/companies-domain';
import {
  GetAllProducts,
  GetProduct,
  GetProductFeatures,
  GetProductLinks,
  GetProductsByCategory,
  GetProductsCount,
  GetProductScreenshots,
  GetProductTags,
  GetPublishedProduct,
  GetPublishedProductsForSitemap,
  GetRankedProducts,
  GetRecentProducts,
  Product as DomainProduct,
  ProductFeature as DomainProductFeature,
  ProductTag,
  Category,
  Tag,
  type CategoryRepository,
  type ProductFeatureRepository,
  type ProductLinkRepository,
  type ProductRepository,
  type ProductScreenshotRepository,
  type ProductTagRepository,
} from '@darun/products-domain';
import {
  AlternativeProduct,
  GetAlternativeProducts,
  type AlternativeProductRepository,
} from '@darun/recommendation-domain';
import { SearchProduct, type SearchableProductRepository } from '@darun/search-domain';
import { TranslationService, type TranslationRepository, computeSourceHash } from '@darun/translation-domain';
import type * as ApolloServer from '@darun/utils-apollo-server';
import { mockedMethods } from '@darun/utils-vitest-config/testing';
import { GetVoteCount, type VoteRepository } from '@darun/voting-domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Product } from '../graphs/Product';
import { ProductQueryResolver } from '../Product.query.resolver';

type ResolverOverrides = Partial<{
  productRepository: ProductRepository;
  categoryRepository: CategoryRepository;
  getProductFeaturesUseCase: GetProductFeatures;
  searchProductUseCase: SearchProduct;
  getPublishedProductUseCase: GetPublishedProduct;
  getAlternativeProductsUseCase: GetAlternativeProducts;
  translationService: TranslationService;
  getRecentProductsUseCase: GetRecentProducts;
  getProductTagsUseCase: GetProductTags;
  getVoteCountUseCase: GetVoteCount;
  getProductLinksUseCase: GetProductLinks;
  getProductScreenshotsUseCase: GetProductScreenshots;
  getPublishedProductsForSitemapUseCase: GetPublishedProductsForSitemap;
}>;

const createProductRepository = (overrides: Partial<ProductRepository> = {}): ProductRepository => ({
  publishById: vi.fn(),
  registerCompanyById: vi.fn<ProductRepository['registerCompanyById']>(),
  updateById: vi.fn<ProductRepository['updateById']>(),
  replaceCategoryIds: vi.fn<ProductRepository['replaceCategoryIds']>(),
  findAllByBeforeIdAndLimit: vi.fn<ProductRepository['findAllByBeforeIdAndLimit']>().mockResolvedValue([]),
  findAllByAfterIdAndLimit: vi.fn<ProductRepository['findAllByAfterIdAndLimit']>().mockResolvedValue([]),
  findAdminPage: vi.fn<ProductRepository['findAdminPage']>(),
  findPublishedByAfterIdAndLimit: vi.fn<ProductRepository['findPublishedByAfterIdAndLimit']>().mockResolvedValue([]),
  findTopNSortByPublishedAtDesc: vi.fn<ProductRepository['findTopNSortByPublishedAtDesc']>().mockResolvedValue([]),
  findRecentPublishedPage: vi.fn(),
  findPublishedByIds: vi.fn<ProductRepository['findPublishedByIds']>().mockResolvedValue([]),
  findPublishedByName: vi.fn<ProductRepository['findPublishedByName']>().mockResolvedValue([]),
  findPublishedByRegisteredName: vi.fn<ProductRepository['findPublishedByRegisteredName']>().mockResolvedValue([]),
  findPublishedCandidatesByIds: vi.fn<ProductRepository['findPublishedCandidatesByIds']>().mockResolvedValue([]),
  findNewestPublishedCandidates: vi.fn<ProductRepository['findNewestPublishedCandidates']>().mockResolvedValue([]),
  findPublishedOneById: vi.fn<ProductRepository['findPublishedOneById']>().mockResolvedValue(null),
  findOneBySlug: vi.fn<ProductRepository['findOneBySlug']>().mockResolvedValue(null),
  findOneById: vi.fn<ProductRepository['findOneById']>().mockResolvedValue(null),
  findOneFreshById: vi.fn<ProductRepository['findOneFreshById']>().mockResolvedValue(null),
  findPublishedOneBySlug: vi.fn<ProductRepository['findPublishedOneBySlug']>().mockResolvedValue(null),
  findOtherPublishedByCompany: vi.fn<ProductRepository['findOtherPublishedByCompany']>().mockResolvedValue([]),
  findPublishedByCategoryId: vi.fn<ProductRepository['findPublishedByCategoryId']>().mockResolvedValue([]),
  countPublishedByCategoryId: vi.fn().mockResolvedValue(0),
  findPublicProductTag: vi.fn(),
  findPublishedByTagId: vi.fn(),
  findVisualApps: vi.fn().mockResolvedValue({ products: [], total: 0 }),
  findVisualAppIds: vi.fn().mockResolvedValue([]),
  findVisualAppsByIds: vi.fn().mockResolvedValue([]),
  findVisualAppPreviews: vi.fn().mockResolvedValue([]),
  findVisualAppCover: vi.fn().mockResolvedValue(null),
  countVisualAppScreenshots: vi.fn().mockResolvedValue(0),
  hasPublishedAlternatives: vi.fn().mockResolvedValue(false),
  findPublishedSharingTags: vi.fn<ProductRepository['findPublishedSharingTags']>().mockResolvedValue([]),
  findPublishedByCategoryIdAndLimit: vi
    .fn<ProductRepository['findPublishedByCategoryIdAndLimit']>()
    .mockResolvedValue([]),
  countPublishedAll: vi.fn<ProductRepository['countPublishedAll']>().mockResolvedValue(0),
  countAll: vi.fn<ProductRepository['countAll']>().mockResolvedValue(0),
  insert: vi.fn<ProductRepository['insert']>().mockResolvedValue(null),
  ...overrides,
});

const createProductFeatureRepository = (
  overrides: Partial<ProductFeatureRepository> = {}
): ProductFeatureRepository => ({
  updateById: vi.fn<ProductFeatureRepository['updateById']>(),
  findOneById: vi.fn<ProductFeatureRepository['findOneById']>().mockResolvedValue(null),
  findManyByProductId: vi.fn<ProductFeatureRepository['findManyByProductId']>().mockResolvedValue([]),
  insert: vi.fn<ProductFeatureRepository['insert']>(),
  ...overrides,
});

const createProductLinkRepository = (): ProductLinkRepository => ({
  insert: vi.fn<ProductLinkRepository['insert']>(),
  findManyByProductId: vi.fn<ProductLinkRepository['findManyByProductId']>().mockResolvedValue([]),
  updateById: vi.fn<ProductLinkRepository['updateById']>(),
  findPublicActionLinks: vi.fn<ProductLinkRepository['findPublicActionLinks']>(),
});

const createProductTagRepository = (): ProductTagRepository => ({
  upsert: vi.fn<ProductTagRepository['upsert']>(),
  findOneByProductId: vi.fn<ProductTagRepository['findOneByProductId']>().mockResolvedValue(null),
  findByProductIds: vi.fn<ProductTagRepository['findByProductIds']>().mockResolvedValue([]),
});

const createProductScreenshotRepository = (): ProductScreenshotRepository => ({
  reorder: vi.fn<ProductScreenshotRepository['reorder']>(),
  findImageReplacementReview: vi.fn<ProductScreenshotRepository['findImageReplacementReview']>(),
  replaceImage: vi.fn<ProductScreenshotRepository['replaceImage']>(),
  findVisibleText: vi.fn<ProductScreenshotRepository['findVisibleText']>(),
  updateVisibleText: vi.fn<ProductScreenshotRepository['updateVisibleText']>(),
  findPublicWritingExamples: vi.fn<ProductScreenshotRepository['findPublicWritingExamples']>(),
  findManyByProductIdSortByPriorityDesc: vi
    .fn<ProductScreenshotRepository['findManyByProductIdSortByPriorityDesc']>()
    .mockResolvedValue([]),
  findById: vi.fn<ProductScreenshotRepository['findById']>().mockResolvedValue(null),
  findCaptureMetadataByScreenshotIds: vi.fn<ProductScreenshotRepository['findCaptureMetadataByScreenshotIds']>(),
  insert: vi.fn<ProductScreenshotRepository['insert']>(),
  deleteById: vi.fn<ProductScreenshotRepository['deleteById']>(),
  deleteWithLock: vi.fn<ProductScreenshotRepository['deleteWithLock']>(),
  updateById: vi.fn<ProductScreenshotRepository['updateById']>(),
  findNearestVisualPublishedBeforeId: vi.fn().mockResolvedValue([]),
  findManyVisualPublishedByFilterAndAfterIdAndLimit: vi
    .fn<ProductScreenshotRepository['findManyVisualPublishedByFilterAndAfterIdAndLimit']>()
    .mockResolvedValue([]),
  findManyVisualPublishedByFilterAndPageAndLimit: vi
    .fn<ProductScreenshotRepository['findManyVisualPublishedByFilterAndPageAndLimit']>()
    .mockResolvedValue([]),
  findVisualPublishedById: vi.fn<ProductScreenshotRepository['findVisualPublishedById']>().mockResolvedValue(null),
  findVisualPublishedPatternExamples: vi
    .fn<ProductScreenshotRepository['findVisualPublishedPatternExamples']>()
    .mockResolvedValue([]),
  countVisualPublishedByFilter: vi
    .fn<ProductScreenshotRepository['countVisualPublishedByFilter']>()
    .mockResolvedValue(0),
  countVisualPublishedByFilters: vi.fn<ProductScreenshotRepository['countVisualPublishedByFilters']>(),
  insertVisualViewEvent: vi.fn<ProductScreenshotRepository['insertVisualViewEvent']>().mockResolvedValue(true),
  setVisualSave: vi.fn().mockResolvedValue({ saved: true }),
  toggleVisualSave: vi.fn<ProductScreenshotRepository['toggleVisualSave']>().mockResolvedValue({ saved: true }),
  isVisualSaved: vi.fn<ProductScreenshotRepository['isVisualSaved']>().mockResolvedValue(false),
  findManyVisualSavedScreenshotsByUser: vi.fn().mockResolvedValue({ screenshots: [], totalCount: 0 }),
  replaceScreenshotUiElements: vi
    .fn<ProductScreenshotRepository['replaceScreenshotUiElements']>()
    .mockResolvedValue([]),
  findScreenshotUiElementsByScreenshotIds: vi
    .fn<ProductScreenshotRepository['findScreenshotUiElementsByScreenshotIds']>()
    .mockResolvedValue({}),
  findVisualSavesByUser: vi
    .fn<ProductScreenshotRepository['findVisualSavesByUser']>()
    .mockResolvedValue({ screenshotIds: [], flowIds: [], totalCount: 0 }),
});

const createCompanyRepository = (): CompanyRepository => ({
  findById: vi.fn<CompanyRepository['findById']>().mockResolvedValue(null),
  findAllWithPagination: vi.fn<CompanyRepository['findAllWithPagination']>().mockResolvedValue({ data: [], total: 0 }),
  findAdminPage: vi.fn<CompanyRepository['findAdminPage']>(),
  findByName: vi.fn<CompanyRepository['findByName']>().mockResolvedValue([]),
  insert: vi.fn<CompanyRepository['insert']>().mockResolvedValue(null),
});

const createSearchableProductRepository = (): SearchableProductRepository => ({
  index: vi.fn<SearchableProductRepository['index']>().mockResolvedValue(true),
  searchProduct: vi.fn<SearchableProductRepository['searchProduct']>().mockResolvedValue([]),
});

const createAlternativeProductRepository = (
  overrides: Partial<AlternativeProductRepository> = {}
): AlternativeProductRepository => ({
  replaceByProductId: vi.fn<AlternativeProductRepository['replaceByProductId']>(),
  updateDescription: vi.fn(),
  findManyByProductId: vi.fn<AlternativeProductRepository['findManyByProductId']>().mockResolvedValue([]),
  findExclusionsByProductId: vi.fn().mockResolvedValue([]),
  exclude: vi.fn(),
  restore: vi.fn(),
  create: vi.fn<AlternativeProductRepository['create']>(),
  deleteMany: vi.fn<AlternativeProductRepository['deleteMany']>().mockResolvedValue(true),
  createMany: vi.fn<AlternativeProductRepository['createMany']>().mockResolvedValue([]),
  ...overrides,
});

const createVoteRepository = (): VoteRepository => ({
  upsertByTargetId: vi.fn<VoteRepository['upsertByTargetId']>(),
  findByTargetId: vi.fn<VoteRepository['findByTargetId']>().mockResolvedValue(null),
  findByTargetIds: vi.fn<VoteRepository['findByTargetIds']>().mockResolvedValue([]),
  findTopNByVoteCount: vi.fn<VoteRepository['findTopNByVoteCount']>().mockResolvedValue([]),
});

const createCategoryRepository = (): CategoryRepository => ({
  findOneBySlug: vi.fn<CategoryRepository['findOneBySlug']>().mockResolvedValue(null),
  findOneById: vi.fn<CategoryRepository['findOneById']>().mockResolvedValue(null),
  findAll: vi.fn<CategoryRepository['findAll']>().mockResolvedValue([]),
  listWithProductCounts: vi.fn<CategoryRepository['listWithProductCounts']>(),
  insert: vi.fn<CategoryRepository['insert']>().mockResolvedValue(null),
  updateById: vi.fn<CategoryRepository['updateById']>(),
});

const createTranslationRepository = (overrides: Partial<TranslationRepository> = {}): TranslationRepository => ({
  findOne: vi.fn<TranslationRepository['findOne']>().mockResolvedValue(null),
  findMany: vi.fn<TranslationRepository['findMany']>().mockResolvedValue([]),
  upsert: vi.fn<TranslationRepository['upsert']>(),
  upsertMany: vi.fn<TranslationRepository['upsertMany']>().mockResolvedValue([]),
  findProductOverrides: vi.fn<TranslationRepository['findProductOverrides']>().mockResolvedValue([]),
  findProductsByName: vi.fn<TranslationRepository['findProductsByName']>().mockResolvedValue([]),
  findByEntity: vi.fn<TranslationRepository['findByEntity']>().mockResolvedValue([]),
  ...overrides,
});

const createTranslationService = (repository = createTranslationRepository()) => new TranslationService(repository);

const createTranslationRow = (value: string, sourceHash?: string) => ({
  id: value,
  entityType: 'ProductFeature',
  entityId: value,
  locale: 'en',
  field: 'name',
  value,
  sourceHash,
  createdAt: new Date(),
  updatedAt: new Date(),
});

const createProductRoot = (locale: string): Product => ({
  id: 'p1',
  name: 'Product 1',
  slug: 'product-1',
  summary: 'Summary 1',
  logoUrl: 'https://example.com/logo.png',
  previousNames: [],
  locale,
});

const createProductQueryResolver = (overrides: ResolverOverrides = {}) => {
  const productRepository = overrides.productRepository ?? createProductRepository();
  const voteRepository = createVoteRepository();

  return new ProductQueryResolver(
    overrides.getRecentProductsUseCase ?? new GetRecentProducts(productRepository),
    new GetRankedProducts(voteRepository, productRepository),
    new GetAllProducts(productRepository),
    new GetProduct(productRepository),
    overrides.getPublishedProductUseCase ?? new GetPublishedProduct(productRepository),
    overrides.getProductLinksUseCase ?? new GetProductLinks(createProductLinkRepository()),
    overrides.getProductTagsUseCase ?? new GetProductTags(createProductTagRepository()),
    overrides.getProductScreenshotsUseCase ?? new GetProductScreenshots(createProductScreenshotRepository()),
    new GetProductsCount(productRepository),
    overrides.getProductFeaturesUseCase ?? new GetProductFeatures(createProductFeatureRepository()),
    new GetCompany(createCompanyRepository()),
    overrides.searchProductUseCase ??
      new SearchProduct(createSearchableProductRepository(), voteRepository, {
        readActive: async () => ({ revision: 1, terms: [] }),
      }),
    overrides.getAlternativeProductsUseCase ??
      new GetAlternativeProducts(createAlternativeProductRepository(), productRepository),
    overrides.getVoteCountUseCase ?? new GetVoteCount(voteRepository),
    new GetProductsByCategory(productRepository, overrides.categoryRepository ?? createCategoryRepository()),
    overrides.translationService ?? createTranslationService(),
    overrides.getPublishedProductsForSitemapUseCase ?? new GetPublishedProductsForSitemap(productRepository),
    productRepository
  );
};

describe('ProductQueryResolver', () => {
  beforeEach(() => vi.stubEnv('CURSOR_SIGNATURE_SECRET', 'category-pagination-test'));
  afterEach(() => vi.unstubAllEnvs());
  it('pages category results without omitting products sharing publication timestamps', async () => {
    const products = ['p3', 'p2', 'p1'].map(
      id =>
        new DomainProduct({
          id,
          name: id,
          slug: id,
          summary: '',
          logoUrl: '',
          publishedAt: new Date('2026-01-01'),
        })
    );
    const repository = createProductRepository({
      findPublishedByCategoryId: vi.fn(async (_category, limit, afterId) =>
        products.filter(product => !afterId || product.id < afterId).slice(0, limit)
      ),
      countPublishedByCategoryId: vi.fn().mockResolvedValue(3),
    });
    const categories = createCategoryRepository();
    mockedMethods(categories).findOneBySlug.mockResolvedValue(
      new Category({
        id: 'category',
        slug: 'tools',
        labelKo: '도구',
        labelEn: 'Tools',
      })
    );
    const resolver = createProductQueryResolver({
      productRepository: repository,
      categoryRepository: categories,
    });
    const first = await resolver.productsByCategory('tools', 'ko', 2);
    expect(first.edges.map(edge => edge.node.id)).toEqual(['p3', 'p2']);
    expect(await first.totalCount).toBe(3);
    expect(first.pageInfo.hasNextPage).toBe(true);
    const second = await resolver.productsByCategory('tools', 'ko', 2, first.pageInfo.endCursor);
    expect(second.edges.map(edge => edge.node.id)).toEqual(['p1']);
    expect(second.pageInfo.hasNextPage).toBe(false);
  });

  it('fetches a bounded visual app page without fetching screenshot collections', async () => {
    const repository = createProductRepository({
      findVisualApps: vi.fn().mockResolvedValue({ products: [], total: 9000 }),
    });
    const resolver = createProductQueryResolver({
      productRepository: repository,
    });
    const result = await resolver.visualApps(24, undefined, 'App', 'app');
    expect(mockedMethods(repository).findVisualApps).toHaveBeenCalledWith({
      limit: 25,
      afterId: undefined,
      query: 'App',
      productSlug: 'app',
    });
    expect(mockedMethods(repository).findVisualAppCover).not.toHaveBeenCalled();
    expect(mockedMethods(repository).countVisualAppScreenshots).not.toHaveBeenCalled();
    expect(result.totalCount).toBe(9000);
  });
  it('rejects overlong visual app queries before the repository reads', async () => {
    const repository = createProductRepository();
    const resolver = createProductQueryResolver({ productRepository: repository });
    await expect(resolver.visualApps(24, undefined, '가'.repeat(101))).rejects.toMatchObject({
      code: 'product/invalid-args',
    });
    expect(mockedMethods(repository).findVisualApps).not.toHaveBeenCalled();
  });

  it.each([
    ['  ' + '나'.repeat(100) + '  ', '나'.repeat(100)],
    ['  Notion  ', 'Notion'],
    ['', ''],
    ['   ', ''],
    [undefined, ''],
  ])('normalizes a supported visual app query before reading: %s', async (query, normalized) => {
    const repository = createProductRepository();
    const resolver = createProductQueryResolver({ productRepository: repository });
    await resolver.visualApps(24, undefined, query, 'fixture-app');
    expect(mockedMethods(repository).findVisualApps).toHaveBeenCalledExactlyOnceWith({
      limit: 25,
      afterId: undefined,
      query: normalized,
      productSlug: 'fixture-app',
    });
  });

  describe('search by registered name', () => {
    const figma = new DomainProduct({
      id: 'figma',
      name: 'Figma',
      slug: 'figma',
      summary: '',
      logoUrl: '',
      publishedAt: new Date('2026-01-01'),
    });
    const searchProductUseCase = (hits: { id: string }[]) =>
      ({ execute: vi.fn().mockResolvedValue(hits) }) as unknown as SearchProduct;
    const warn = () => vi.spyOn(console, 'warn').mockImplementation(() => {});
    afterEach(() => vi.restoreAllMocks());

    it('finds a registered service by name when the search index has no hits', async () => {
      const logged = warn();
      const repository = createProductRepository({ findPublishedByName: vi.fn().mockResolvedValue([figma]) });
      const resolver = createProductQueryResolver({
        productRepository: repository,
        searchProductUseCase: searchProductUseCase([]),
      });

      expect((await resolver.searchProducts('  figma ', 'ko')).map(product => product.slug)).toEqual(['figma']);
      expect(mockedMethods(repository).findPublishedByName).toHaveBeenCalledExactlyOnceWith(
        'figma',
        expect.any(Number)
      );
      await resolver.searchProducts('피그마'.normalize('NFD'), 'ko');
      expect(mockedMethods(repository).findPublishedByName).toHaveBeenLastCalledWith('피그마', expect.any(Number));
      const [result] = await resolver.productSearchResults('figma', 'ko');
      expect(result).toMatchObject({ product: { slug: 'figma' }, match: null });
      // Search terms can contain personal text, so only the count is logged.
      expect(JSON.stringify(logged.mock.calls)).not.toContain('figma');
    });

    it('keeps registered names searchable while the search index is down, and reports the outage otherwise', async () => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      warn();
      const outage = Object.assign(new Error('search store unreachable'), { code: 'SEARCH_UNAVAILABLE' });
      const repository = createProductRepository({
        findPublishedByName: vi.fn(async (name: string) => (name === 'figma' ? [figma] : [])),
      });
      const execute = vi.fn().mockRejectedValue(outage);
      const resolver = createProductQueryResolver({
        productRepository: repository,
        searchProductUseCase: { execute } as unknown as SearchProduct,
      });

      const [result] = await resolver.productSearchResults('figma', 'ko');
      expect(result).toMatchObject({ product: { slug: 'figma' }, match: null });
      expect(logged).toHaveBeenCalledOnce();
      await expect(resolver.productSearchResults('collaboration', 'ko')).rejects.toBe(outage);

      const defect = new Error('ranking failed');
      execute.mockRejectedValue(defect);
      await expect(resolver.productSearchResults('figma', 'ko')).rejects.toBe(defect);
    });

    it('suggests visual apps by name while the search index is down', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const outage = Object.assign(new Error('search store unreachable'), { code: 'SEARCH_UNAVAILABLE' });
      const findVisualApps = vi.fn().mockResolvedValue({ products: [figma], total: 1 });
      const resolver = createProductQueryResolver({
        productRepository: createProductRepository({ findVisualApps }),
        searchProductUseCase: { execute: vi.fn().mockRejectedValue(outage) } as unknown as SearchProduct,
      });

      expect((await resolver.visualAppSuggestions('figma', 5)).map(app => app.slug)).toEqual(['figma']);
      findVisualApps.mockResolvedValue({ products: [], total: 0 });
      await expect(resolver.visualAppSuggestions('missing', 5)).rejects.toBe(outage);
    });

    it('finds a service by the name shown on the English page', async () => {
      const named = (id: string) =>
        new DomainProduct({ id, name: id, slug: id, summary: '', logoUrl: '', publishedAt: new Date('2026-01-01') });
      const catalog = new Map(['trail', 'trail-map', 'other'].map(id => [id, named(id)]));
      const translationService = createTranslationService();
      const lookup = vi.spyOn(translationService, 'findProductsByName').mockResolvedValue([
        { entityId: 'trail', exact: true },
        { entityId: 'trail-map', exact: false },
      ]);
      const search = (hits: { id: string }[]) =>
        createProductQueryResolver({
          productRepository: createProductRepository({
            findPublishedByIds: vi.fn(async (ids: string[]) => ids.flatMap(id => catalog.get(id) ?? [])),
          }),
          searchProductUseCase: searchProductUseCase(hits),
          translationService,
        });
      const slugs = async (hits: { id: string }[], locale: string) =>
        (await search(hits).searchProducts('Footprints', locale)).map(product => product.slug);

      expect(await slugs([], 'en')).toEqual(['trail', 'trail-map']);
      expect(await slugs([{ id: 'other' }], 'en')).toEqual(['trail', 'other', 'trail-map']);
      lookup.mockClear();
      expect(await slugs([{ id: 'other' }], 'ko')).toEqual(['other']);
      expect(lookup).not.toHaveBeenCalled();
    });

    describe('when names shown on the English page cannot be looked up', () => {
      const unavailable = Object.assign(new Error('lookup of Footprints failed'), { name: 'StorageError' });
      const searches = (indexed: DomainProduct[], findPublishedByName = vi.fn().mockResolvedValue([])) => {
        const translationService = createTranslationService();
        vi.spyOn(translationService, 'findProductsByName').mockRejectedValue(unavailable);
        const resolver = createProductQueryResolver({
          productRepository: createProductRepository({
            findPublishedByIds: vi.fn(async (ids: string[]) =>
              ids.map(id => indexed.find(product => product.id === id) ?? null)
            ),
            findPublishedByName,
          }),
          searchProductUseCase: searchProductUseCase([{ id: 'paused' }, ...indexed]),
          translationService,
        });
        return [
          () => resolver.searchProducts('Footprints', 'en'),
          async () => (await resolver.productSearchResults('Footprints', 'en')).map(result => result.product),
        ];
      };
      const other = new DomainProduct({ ...figma, id: 'other', slug: 'other' });

      it('keeps the public services already found in their order', async () => {
        const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
        for (const search of searches([other, figma])) {
          expect((await search()).map(product => product.slug)).toEqual(['other', 'figma']);
        }
        expect(logged.mock.calls).toEqual(
          Array.from({ length: 2 }, () => ['Translated product name lookup failed', 'StorageError'])
        );
      });

      it('reports the failure instead of an empty result when nothing else was found', async () => {
        for (const search of searches([])) await expect(search()).rejects.toBe(unavailable);
      });
    });

    describe('when the index only holds services that mention the searched name', () => {
      const service = (id: string, name: string, previousNames: string[] = []) =>
        new DomainProduct({ ...figma, id, slug: id, name, previousNames });
      const mention = service('mention', '디자인 도구');
      const partial = service('orbit-notes', 'Orbit Notes');
      const search = (indexed: DomainProduct[], registered: DomainProduct[] | Error) => {
        const findPublishedByRegisteredName = vi.fn(async () => {
          if (registered instanceof Error) throw registered;
          return registered;
        });
        const resolver = createProductQueryResolver({
          productRepository: createProductRepository({
            findPublishedByIds: vi.fn(async (ids: string[]) =>
              ids.map(id => indexed.find(product => product.id === id) ?? null)
            ),
            findPublishedByRegisteredName,
          }),
          searchProductUseCase: searchProductUseCase(indexed),
        });
        const slugs = async (query: string) => {
          const found = (await resolver.searchProducts(query, 'ko')).map(product => product.slug);
          const results = await resolver.productSearchResults(query, 'ko');
          expect(results.map(result => result.product.slug)).toEqual(found);
          return found;
        };
        return { slugs };
      };

      it.each([
        ['name', service('new', 'Orbit (오빗)'), 'orbit'],
        ['name in another spacing', service('new', 'Or Bit'), 'orbit'],
        ['previous name', service('new', 'Comet', ['Orbit']), 'Orbit'],
        ['slug', service('orbit', '궤도'), 'ORBIT'],
      ])(
        'puts the service registered under that %s first without the other name matches',
        async (_case, named, query) => {
          warn();
          const { slugs } = search([mention, partial], [named]);
          expect(await slugs(query)).toEqual([named.slug, 'mention', 'orbit-notes']);
        }
      );

      it('lists a service that the index already found only once and keeps the index order', async () => {
        const named = service('orbit', 'Orbit');
        const logged = warn();
        expect(await search([named, mention, partial], [named]).slugs('orbit')).toEqual([
          'orbit',
          'mention',
          'orbit-notes',
        ]);
        expect(logged).not.toHaveBeenCalled();
        const spaced = service('orbit-app', 'Or Bit');
        expect(await search([spaced, mention], [named, spaced]).slugs('orbit')).toEqual([
          'orbit',
          'orbit-app',
          'mention',
        ]);
      });

      it('adds the service that took over a name the index only knows as the previous name of another', async () => {
        warn();
        const former = service('comet', 'Comet', ['Orbit']);
        const { slugs } = search([former, mention, partial], [former, service('new', 'Orbit')]);
        expect(await slugs('orbit')).toEqual(['new', 'comet', 'mention', 'orbit-notes']);
      });

      it('reports only services that the index should have found by name', async () => {
        const logged = warn();
        const slugOnly = service('orbit', '궤도');
        expect(await search([mention], [slugOnly]).slugs('orbit')).toEqual(['orbit', 'mention']);
        expect(logged).not.toHaveBeenCalled();
        await search([mention], [slugOnly, service('new', 'Or Bit'), service('comet', 'Comet', ['Orbit'])]).slugs(
          'orbit'
        );
        expect(logged).toHaveBeenCalledWith('Product search index missed registered names', { matched: 2 });
      });

      it('keeps the indexed services when the registered names cannot be read', async () => {
        const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(await search([mention], new Error('names of orbit unavailable')).slugs('orbit')).toEqual(['mention']);
        expect(logged).toHaveBeenCalledWith('Registered product name lookup failed', 'Error');
        expect(JSON.stringify(logged.mock.calls)).not.toContain('orbit');
      });
    });

    it('does not report a service found only by its slug when the search index has no hits', async () => {
      const logged = warn();
      const slugOnly = new DomainProduct({ ...figma, name: '피그마' });
      const resolver = createProductQueryResolver({
        productRepository: createProductRepository({ findPublishedByName: vi.fn().mockResolvedValue([slugOnly]) }),
        searchProductUseCase: searchProductUseCase([]),
      });
      expect(await resolver.searchProducts('fig', 'ko')).toHaveLength(1);
      expect(logged).not.toHaveBeenCalled();
    });

    it('leaves blank searches to the search index', async () => {
      const repository = createProductRepository();
      const resolver = createProductQueryResolver({
        productRepository: repository,
        searchProductUseCase: searchProductUseCase([]),
      });
      expect(await resolver.searchProducts('   ', 'ko')).toEqual([]);
      expect(mockedMethods(repository).findPublishedByName).not.toHaveBeenCalled();
    });

    it.each(['figma', '카카오 맵'])(
      'suggests visual apps by name when the search index has no hits: %s',
      async query => {
        const repository = createProductRepository({
          findVisualApps: vi.fn().mockResolvedValue({ products: [figma], total: 1 }),
        });
        const resolver = createProductQueryResolver({
          productRepository: repository,
          searchProductUseCase: searchProductUseCase([]),
        });
        const suggestions = await resolver.visualAppSuggestions(query, 5);
        expect(suggestions.map(app => app.slug)).toEqual(['figma']);
        expect(mockedMethods(repository).findVisualApps).toHaveBeenCalledExactlyOnceWith({ limit: 5, query });
      }
    );

    describe('when the index finds other visual apps', () => {
      const app = (id: string, name: string) => new DomainProduct({ ...figma, id, slug: id, name });
      const similar = [app('kakao-map', '카카오맵'), app('t-map', '티맵')];
      const naverMap = app('naver-map', '네이버 지도 (Naver Map)');
      const suggest = (registered: DomainProduct[] | Error, eligible: DomainProduct[], indexed = similar) => {
        const repository = createProductRepository({
          findVisualAppIds: vi.fn().mockResolvedValue(eligible.map(product => product.id)),
          findVisualAppsByIds: vi.fn(async (ids: string[]) => eligible.filter(product => ids.includes(product.id))),
          findPublishedByRegisteredName: vi.fn(async () => {
            if (registered instanceof Error) throw registered;
            return registered;
          }),
        });
        const resolver = createProductQueryResolver({
          productRepository: repository,
          searchProductUseCase: searchProductUseCase(indexed),
        });
        return async (query: string, first = 8) =>
          (await resolver.visualAppSuggestions(query, first)).map(product => product.slug);
      };

      it('띄어쓰기가 달라도 이름이 같은 앱을 맨 앞에 제안하고 개수 제한을 지킨다', async () => {
        const suggestions = suggest([naverMap], [naverMap, ...similar]);
        expect(await suggestions('네이버지도')).toEqual(['naver-map', 'kakao-map', 't-map']);
        expect(await suggestions('네이버지도', 2)).toEqual(['naver-map', 'kakao-map']);
      });

      it('색인이 이미 찾은 앱은 한 번만 제안하고 색인 순서를 유지한다', async () => {
        const suggestions = suggest([naverMap], [naverMap, ...similar], [similar[0], naverMap]);
        expect(await suggestions('네이버지도')).toEqual(['kakao-map', 'naver-map']);
      });

      it('공개 화면이 없는 앱은 이름이 같아도 제안하지 않는다', async () => {
        expect(await suggest([naverMap], similar)('네이버지도')).toEqual(['kakao-map', 't-map']);
      });

      it('이름을 조회하지 못하면 색인이 찾은 앱을 제안한다', async () => {
        const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
        const suggestions = suggest(new Error('names of 네이버지도 unavailable'), similar);
        expect(await suggestions('네이버지도')).toEqual(['kakao-map', 't-map']);
        expect(logged).toHaveBeenCalledWith('Registered product name lookup failed', 'Error');
        expect(JSON.stringify(logged.mock.calls)).not.toContain('네이버지도');
      });
    });
  });

  describe('features', () => {
    const features = [
      new DomainProductFeature({ id: 'f1', name: '이름 1', summary: '요약 1', emoji: '🚀', productId: 'p1' }),
      new DomainProductFeature({ id: 'f2', name: '이름 2', summary: '', emoji: '🔥', productId: 'p1' }),
      new DomainProductFeature({ id: 'f3', name: '이름 3', emoji: '💡', productId: 'p1' }),
    ];
    const createFeatureResolver = (translationService: TranslationService) =>
      createProductQueryResolver({
        getProductFeaturesUseCase: new GetProductFeatures(
          createProductFeatureRepository({
            findManyByProductId: vi.fn().mockResolvedValue(features),
          })
        ),
        translationService,
      });

    it('존재하는 name·summary를 한 번에 번역하고 없는 필드와 순서를 유지한다', async () => {
      const findMany = vi.fn<TranslationRepository['findMany']>().mockResolvedValue([
        {
          ...createTranslationRow('Summary one', computeSourceHash('요약 1', 'summary')),
          entityId: 'f1',
          field: 'summary',
        },
        { ...createTranslationRow('Name one', computeSourceHash('이름 1', 'name')), entityId: 'f1' },
        { ...createTranslationRow('Stale name', computeSourceHash('이전 이름', 'name')), entityId: 'f2' },
      ]);
      const repository = createTranslationRepository({ findMany });
      const resolver = createFeatureResolver(createTranslationService(repository));
      expect(await resolver.features(createProductRoot('en'))).toEqual([
        { ...features[0], name: 'Name one', summary: 'Summary one' },
        features[1],
        features[2],
      ]);
      expect(findMany).toHaveBeenCalledExactlyOnceWith({
        entityType: 'ProductFeature',
        locale: 'en',
        entities: [
          { entityId: 'f1', field: 'name' },
          { entityId: 'f1', field: 'summary' },
          { entityId: 'f2', field: 'name' },
          { entityId: 'f2', field: 'summary' },
          { entityId: 'f3', field: 'name' },
        ],
      });
      expect(mockedMethods(repository).findOne).not.toHaveBeenCalled();
    });

    it('번역 호출 자체가 실패해도 모든 기능의 원문을 반환한다', async () => {
      const service = createTranslationService();
      vi.spyOn(service, 'getTranslations').mockRejectedValue(new Error('translation unavailable'));
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        expect(await createFeatureResolver(service).features(createProductRoot('en'))).toEqual(features);
      } finally {
        log.mockRestore();
      }
    });
  });

  describe('alternatives', () => {
    const selectedAlternatives = () =>
      new GetAlternativeProducts(
        createAlternativeProductRepository({
          findManyByProductId: vi.fn().mockResolvedValue(
            ['alt-2', 'p1', 'alt-1', 'gone'].map(
              alternativeProductId =>
                new AlternativeProduct({
                  productId: 'p1',
                  alternativeProductId,
                })
            )
          ),
        }),
        {
          findPublishedByIds: async ids =>
            ids.map(
              id =>
                new DomainProduct({
                  id,
                  slug: id,
                  name: id,
                  summary: '',
                  logoUrl: '',
                })
            ),
        }
      );

    it('자기 관계와 부재 상품을 제외하고 대안을 한 번에 읽어 원래 순서를 유지한다', async () => {
      const productRepository = createProductRepository({
        findPublishedByIds: vi.fn<ProductRepository['findPublishedByIds']>(async ids =>
          ids.map(id =>
            id === 'gone'
              ? null
              : new DomainProduct({
                  id,
                  name: id,
                  slug: id,
                  summary: id,
                  logoUrl: '',
                })
          )
        ),
      });
      const resolver = createProductQueryResolver({
        getAlternativeProductsUseCase: selectedAlternatives(),
        getPublishedProductUseCase: new GetPublishedProduct(productRepository),
      });

      const result = await resolver.alternatives(createProductRoot('ko'));

      expect(result.map(product => product.id)).toEqual(['alt-2', 'alt-1']);
      expect(mockedMethods(productRepository).findPublishedByIds).toHaveBeenCalledExactlyOnceWith([
        'alt-2',
        'alt-1',
        'gone',
      ]);
      expect(mockedMethods(productRepository).findPublishedOneById).not.toHaveBeenCalled();
    });

    it('공통 상품 조회 장애를 빈 대안 목록으로 숨기지 않는다', async () => {
      const failure = new Error('Database connection lost');
      const repository = createProductRepository({
        findPublishedByIds: vi.fn().mockRejectedValue(failure),
        findPublishedOneById: vi.fn().mockRejectedValue(failure),
      });
      const resolver = createProductQueryResolver({
        getAlternativeProductsUseCase: selectedAlternatives(),
        getPublishedProductUseCase: new GetPublishedProduct(repository),
      });

      await expect(resolver.alternatives(createProductRoot('en'))).rejects.toBe(failure);
    });
  });

  describe('selected field isolation', () => {
    it('does not eagerly load any related fields for 30 product nodes', async () => {
      const products = Array.from(
        { length: 30 },
        (_, index) =>
          new DomainProduct({
            id: `p${index}`,
            name: 'Product',
            slug: `product-${index}`,
            summary: '',
            logoUrl: '',
          })
      );
      const related = {
        getProductTagsUseCase: new GetProductTags(createProductTagRepository()),
        getVoteCountUseCase: new GetVoteCount(createVoteRepository()),
        getProductLinksUseCase: new GetProductLinks(createProductLinkRepository()),
        getProductScreenshotsUseCase: new GetProductScreenshots(createProductScreenshotRepository()),
        getProductFeaturesUseCase: new GetProductFeatures(createProductFeatureRepository()),
      };
      const spies = Object.values(related).map(useCase => vi.spyOn(useCase, 'execute'));
      const resolver = createProductQueryResolver({
        ...related,
        getRecentProductsUseCase: new GetRecentProducts(
          createProductRepository({
            findTopNSortByPublishedAtDesc: vi.fn().mockResolvedValue(products),
          })
        ),
      });
      expect(await resolver.recentProducts(30, 'ko')).toHaveLength(30);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    });
    it('does not erase a healthy selected field when a peer product lookup fails', async () => {
      const tags = new GetProductTags(createProductTagRepository());
      const healthy = new ProductTag({
        productId: 'healthy',
        tags: [new Tag({ id: 'tag', name: 'Healthy' })],
      });
      vi.spyOn(tags, 'execute').mockImplementation(async ({ productId }) => {
        if (productId === 'broken') throw new Error('one item failed');
        return healthy;
      });
      const resolver = createProductQueryResolver({
        getProductTagsUseCase: tags,
      });
      const result = await Promise.allSettled([
        resolver.tags({ ...createProductRoot('ko'), id: 'broken' }),
        resolver.tags({ ...createProductRoot('ko'), id: 'healthy' }),
      ]);
      expect(result).toEqual([
        { status: 'rejected', reason: new Error('one item failed') },
        { status: 'fulfilled', value: healthy.tags },
      ]);
    });
    it('태그 조회는 선택될 때만 실행하며 실패를 전달한다', async () => {
      const recentProductsUseCase = new GetRecentProducts(
        createProductRepository({
          findTopNSortByPublishedAtDesc: vi.fn().mockResolvedValue([
            new DomainProduct({
              id: 'p1',
              name: 'Product 1',
              slug: 'product-1',
              summary: 'Summary 1',
              logoUrl: 'https://example.com/logo.png',
            }),
          ]),
        })
      );

      const rejectingTagsUseCase = new GetProductTags(createProductTagRepository());
      vi.spyOn(rejectingTagsUseCase, 'execute').mockRejectedValue(new Error('Tags batch failed'));

      const resolver = createProductQueryResolver({
        getRecentProductsUseCase: recentProductsUseCase,
        getProductTagsUseCase: rejectingTagsUseCase,
      });

      const result = await resolver.recentProducts(10, 'ko');

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('p1');
      expect(mockedMethods(rejectingTagsUseCase).execute).not.toHaveBeenCalled();

      await expect(resolver.tags(result[0])).rejects.toThrow('Tags batch failed');
    });

    it('태그 오류를 전달하면서 다른 보조 필드의 기존 오류 대체 동작은 유지한다', async () => {
      const recentProductsUseCase = new GetRecentProducts(
        createProductRepository({
          findTopNSortByPublishedAtDesc: vi.fn().mockResolvedValue([
            new DomainProduct({
              id: 'p1',
              name: 'Product 1',
              slug: 'product-1',
              summary: 'Summary 1',
              logoUrl: 'https://example.com/logo.png',
            }),
          ]),
        })
      );

      const rejectingTagsUseCase = new GetProductTags(createProductTagRepository());
      vi.spyOn(rejectingTagsUseCase, 'execute').mockRejectedValue(new Error('Tags batch failed'));

      const rejectingVoteCountUseCase = new GetVoteCount(createVoteRepository());
      vi.spyOn(rejectingVoteCountUseCase, 'execute').mockRejectedValue(new Error('Vote count batch failed'));

      const rejectingLinksUseCase = new GetProductLinks(createProductLinkRepository());
      vi.spyOn(rejectingLinksUseCase, 'execute').mockRejectedValue(new Error('Links batch failed'));

      const rejectingScreenshotsUseCase = new GetProductScreenshots(createProductScreenshotRepository());
      vi.spyOn(rejectingScreenshotsUseCase, 'execute').mockRejectedValue(new Error('Screenshots batch failed'));

      const rejectingFeaturesUseCase = new GetProductFeatures(createProductFeatureRepository());
      vi.spyOn(rejectingFeaturesUseCase, 'execute').mockRejectedValue(new Error('Features batch failed'));

      const resolver = createProductQueryResolver({
        getRecentProductsUseCase: recentProductsUseCase,
        getProductTagsUseCase: rejectingTagsUseCase,
        getVoteCountUseCase: rejectingVoteCountUseCase,
        getProductLinksUseCase: rejectingLinksUseCase,
        getProductScreenshotsUseCase: rejectingScreenshotsUseCase,
        getProductFeaturesUseCase: rejectingFeaturesUseCase,
      });

      const result = await resolver.recentProducts(10, 'ko');

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('p1');

      await expect(resolver.tags(result[0])).rejects.toThrow('Tags batch failed');

      const voteCount = await resolver.voteCount(result[0]);
      expect(voteCount).toBeNull();

      const links = await resolver.links(result[0]);
      expect(links).toEqual([]);

      const screenshots = await resolver.screenshots(result[0]);
      expect(screenshots).toEqual([]);

      const features = await resolver.features(result[0]);
      expect(features).toEqual([]);
    });
  });

  describe('translateProducts with summary', () => {
    it('returns translated summary when en locale is requested and translation exists', async () => {
      const product = new DomainProduct({
        id: 'p1',
        name: '노션',
        slug: 'notion',
        summary: '올인원 생산성 도구',
        description: '한국어 설명',
        logoUrl: 'https://example.com/logo.png',
      });

      const publishedProductRepository = createProductRepository({
        findPublishedOneBySlug: vi.fn().mockResolvedValue(product),
      });
      const getPublishedProductUseCase = new GetPublishedProduct(publishedProductRepository);

      const translationRepository = createTranslationRepository({
        findMany: vi.fn().mockResolvedValue([
          {
            id: 't1',
            entityType: 'Product',
            entityId: 'p1',
            locale: 'en',
            field: 'name',
            value: 'Notion',
            sourceHash: computeSourceHash('노션'),
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          {
            id: 't2',
            entityType: 'Product',
            entityId: 'p1',
            locale: 'en',
            field: 'summary',
            value: 'All-in-one productivity tool',
            sourceHash: computeSourceHash('올인원 생산성 도구'),
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          {
            id: 't3',
            entityType: 'Product',
            entityId: 'p1',
            locale: 'en',
            field: 'description',
            value: 'English description',
            sourceHash: computeSourceHash('한국어 설명', 'description'),
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ]),
      });

      const resolver = createProductQueryResolver({
        getPublishedProductUseCase,
        translationService: new TranslationService(translationRepository),
      });

      const result = await resolver.productBySlug('notion', 'en');

      expect(result).not.toBeNull();
      expect(result?.name).toBe('Notion');
      expect(result?.summary).toBe('All-in-one productivity tool');
      expect(result?.description).toBe('English description');
    });

    it('falls back to original Korean summary when translation is absent', async () => {
      const product = new DomainProduct({
        id: 'p1',
        name: '노션',
        slug: 'notion',
        summary: '올인원 생산성 도구',
        logoUrl: 'https://example.com/logo.png',
      });

      const publishedProductRepository = createProductRepository({
        findPublishedOneBySlug: vi.fn().mockResolvedValue(product),
      });
      const getPublishedProductUseCase = new GetPublishedProduct(publishedProductRepository);

      const translationRepository = createTranslationRepository({
        findMany: vi.fn().mockResolvedValue([]),
      });

      const resolver = createProductQueryResolver({
        getPublishedProductUseCase,
        translationService: new TranslationService(translationRepository),
      });

      const result = await resolver.productBySlug('notion', 'en');

      expect(result).not.toBeNull();
      expect(result?.name).toBe('노션');
      expect(result?.summary).toBe('올인원 생산성 도구');
    });
  });

  describe('publishedProductsForSitemap', () => {
    it('returns published products for sitemap without requiring admin authorization', async () => {
      const mockProducts = [
        new DomainProduct({
          id: 'p1',
          name: 'Product 1',
          slug: 'product-1',
          summary: 'Summary 1',
          logoUrl: 'https://example.com/logo.png',
          publishedAt: new Date(),
        }),
      ];

      const publishedProductRepository = createProductRepository({
        findPublishedByAfterIdAndLimit: vi.fn().mockResolvedValue(mockProducts),
      });

      const resolver = createProductQueryResolver({
        getPublishedProductsForSitemapUseCase: new GetPublishedProductsForSitemap(publishedProductRepository),
      });

      const result = await resolver.publishedProductsForSitemap(100);

      expect(result).toHaveLength(1);
      expect(result[0].slug).toBe('product-1');
    });
  });
});
