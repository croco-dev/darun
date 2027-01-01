import { GetCompany } from '@darun/companies-domain';
import { Company } from '@darun/companies-feature/server';
import type { ProductRepository } from '@darun/products-domain';
import {
  GetAdminProductPage,
  GetAllProducts,
  GetCategories,
  GetProduct,
  GetProductFeatures,
  GetProductLinks,
  GetProductScreenshots,
  GetProductsCount,
  GetProductTags,
  GetPublishedProduct,
  GetPublishedProductsForSitemap,
  GetRankedProducts,
  GetRecentlyVotedProducts,
  GetRecentProducts,
  GetProductsByCategory,
  Product as DomainProduct,
  normalizeVisualQuery,
} from '@darun/products-domain';
import { ProductRepositoryToken } from '@darun/products-domain';
import { GetAlternativeProducts, type AlternativeProduct } from '@darun/recommendation-domain';
import { ProductSearchMatchField, SearchProduct, type ProductSearchMatch } from '@darun/search-domain';
import { matchRegisteredName } from '@darun/search-domain/names';
import { TranslationService } from '@darun/translation-domain';
import { ConnectionArgs, type GraphQLContext } from '@darun/utils-apollo-server';
import {
  AdminListSort,
  adminListPageSize,
  adminListQuery,
  adminListScope,
  AuthRole,
  Connection,
  createAdminListConnection,
  Cursor,
  decodeAdminListCursor,
  decodeTimestampCursor,
  encodeTimestampCursor,
  selectsFieldPath,
} from '@darun/utils-apollo-server';
import { GetVoteCount } from '@darun/voting-domain';
import type { GraphQLResolveInfo } from 'graphql';
import { Arg, Args, Authorized, Ctx, FieldResolver, ID, Info, Int, Query, Resolver, Root } from 'type-graphql';
import { Inject, Service } from 'typedi';
import { AdminProductStatusGraph } from './graphs/AdminProductStatus';
import { Feature } from './graphs/Feature';
import { Link } from './graphs/Link';
import { Product } from './graphs/Product';
import { ProductActionLinkPage } from './graphs/ProductActionLinkPage';
import { ManualAlternativeDescription, ProductAlternative } from './graphs/ProductAlternativeDescription';
import { ProductAlternativeManagement } from './graphs/ProductAlternativeManagement';
import { ProductLinkRole } from './graphs/ProductLinkRole';
import { ProductConnection } from './graphs/ProductPagination';
import { ProductSearchResult } from './graphs/ProductSearchResult';
import { PublicProductTag } from './graphs/PublicProductTag';
import { RecentlyVotedProducts } from './graphs/RecentlyVotedProducts';
import { RecentProductPage } from './graphs/RecentProductPage';
import { Screenshot, withAdminScreenshotScope } from './graphs/Screenshot';
import { Tag } from './graphs/Tag';
import { localizeProductFeatures } from './localizeProductFeatures';

const adminProductRead = Symbol('adminProductRead');

type ProductRead = Product & {
  locale?: string;
  [adminProductRead]?: true;
};

type PublishedProduct = DomainProduct;

const MAX_LIST_LIMIT = 100;
const RECENT_PRODUCT_CURSOR_SCOPE = 'recent-products';
const MAX_SITEMAP_LIMIT = 200;
const MAX_SEARCH_RESULTS = 100;
const MAX_VISUAL_APP_SUGGESTIONS = 8;
const OTHER_COMPANY_PRODUCT_LIMIT = 4;

function validateListLimit(first: number, max: number): number {
  const limit = first;
  if (!Number.isInteger(limit) || limit < 1 || limit > max) {
    throw new Error('pagination/invalid-connection-args');
  }
  return limit;
}

function selectsProductDescription(info?: GraphQLResolveInfo, containers: string[] = []): boolean {
  return !info || selectsFieldPath(info, [...containers, 'description']);
}

@Resolver(() => Product)
@Service()
export class ProductQueryResolver {
  @Inject(() => GetRecentlyVotedProducts)
  private readonly getRecentlyVotedProductsUseCase!: GetRecentlyVotedProducts;

  @Inject(() => GetCategories)
  private readonly getCategoriesUseCase!: GetCategories;

  @Inject(() => GetAdminProductPage)
  private readonly getAdminProductPageUseCase!: GetAdminProductPage;

  constructor(
    private readonly getRecentProductsUseCase: GetRecentProducts,
    private readonly getRankedProductsUseCase: GetRankedProducts,
    private readonly getAllProductsUseCase: GetAllProducts,
    private readonly getProductUseCase: GetProduct,
    private readonly getPublishedProductUseCase: GetPublishedProduct,
    private readonly getProductLinksUseCase: GetProductLinks,
    private readonly getProductTagsUseCase: GetProductTags,
    private readonly getProductScreenshotsUseCase: GetProductScreenshots,
    private readonly getProductsCountUseCase: GetProductsCount,
    private readonly getProductFeaturesUseCase: GetProductFeatures,
    private readonly getCompanyUseCase: GetCompany,
    private readonly searchProductUseCase: SearchProduct,
    private readonly getAlternativeProductsUseCase: GetAlternativeProducts,
    private readonly getVoteCountUseCase: GetVoteCount,
    private readonly getProductsByCategoryUseCase: GetProductsByCategory,
    private readonly translationService: TranslationService,
    private readonly getPublishedProductsForSitemapUseCase: GetPublishedProductsForSitemap,
    @Inject(ProductRepositoryToken)
    private readonly productRepository: ProductRepository
  ) {}

  private normalizeLocale(locale: string): 'ko' | 'en' {
    return locale === 'en' ? 'en' : 'ko';
  }

  private async translateProduct(
    product: PublishedProduct,
    locale: string,
    includeDescription: boolean
  ): Promise<ProductRead> {
    const [translatedProduct] = await this.translateProducts([product], locale, includeDescription);

    return translatedProduct;
  }

  private async translateProducts(
    products: PublishedProduct[],
    locale: string,
    includeDescription: boolean
  ): Promise<ProductRead[]> {
    const normalizedLocale = this.normalizeLocale(locale);

    if (products.length === 0) {
      return [];
    }

    const localizedProducts = products.map(product => ({
      ...product,
      locale: normalizedLocale,
    }));

    if (normalizedLocale === 'ko') {
      return localizedProducts;
    }

    try {
      const translatedFields = await this.translationService.getTranslations({
        entityType: 'Product',
        locale: normalizedLocale,
        entries: localizedProducts.flatMap(product => {
          const entries = [
            {
              entityId: product.id,
              field: 'name',
              koreanValue: product.name,
            },
          ];

          if (typeof product.summary === 'string') {
            entries.push({
              entityId: product.id,
              field: 'summary',
              koreanValue: product.summary,
            });
          }

          if (includeDescription && typeof product.description === 'string') {
            entries.push({
              entityId: product.id,
              field: 'description',
              koreanValue: product.description,
            });
          }

          return entries;
        }),
      });

      return localizedProducts.map(product => ({
        ...product,
        name: translatedFields.get(`${product.id}:name`) ?? product.name,
        summary:
          typeof product.summary === 'string'
            ? (translatedFields.get(`${product.id}:summary`) ?? product.summary)
            : product.summary,
        description:
          typeof product.description === 'string'
            ? (translatedFields.get(`${product.id}:description`) ?? product.description)
            : undefined,
      }));
    } catch (error) {
      console.error('Failed to translate products, returning default products:', error);
      return localizedProducts;
    }
  }

  @Query(() => [Product])
  public async recentProducts(
    @Arg('first', () => Int) first: number,
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string,
    @Info() info?: GraphQLResolveInfo
  ) {
    const products = await this.getRecentProductsUseCase.execute({
      limit: validateListLimit(first, MAX_LIST_LIMIT),
    });
    const translated = await this.translateProducts(products, locale, selectsProductDescription(info));
    return translated;
  }

  @Query(() => RecentProductPage, { name: 'recentProductsPage' })
  public async recentProductsPage(
    @Arg('first', () => Int) first: number,
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string,
    @Arg('after', () => String, { nullable: true }) after?: string,
    @Info() info?: GraphQLResolveInfo
  ): Promise<RecentProductPage> {
    const cursor = after == null ? undefined : decodeTimestampCursor(RECENT_PRODUCT_CURSOR_SCOPE, after);
    const { products, nextPosition } = await this.getRecentProductsUseCase.page(
      validateListLimit(first, MAX_LIST_LIMIT),
      cursor && { publishedAt: cursor.createdAt, id: cursor.id }
    );
    return {
      products: await this.translateProducts(products, locale, selectsProductDescription(info, ['products'])),
      nextCursor:
        nextPosition &&
        encodeTimestampCursor(RECENT_PRODUCT_CURSOR_SCOPE, {
          createdAt: nextPosition.publishedAt,
          id: nextPosition.id,
        }),
    };
  }

  @Query(() => [Product])
  public async rankedProducts(
    @Arg('first', () => Int) first: number,
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string,
    @Info() info?: GraphQLResolveInfo
  ) {
    const products = await this.getRankedProductsUseCase.execute({
      limit: validateListLimit(first, MAX_LIST_LIMIT),
    });
    const translated = await this.translateProducts(products, locale, selectsProductDescription(info));
    return translated;
  }

  @Query(() => RecentlyVotedProducts, { name: 'recentlyVotedProducts' })
  public async recentlyVotedProducts(
    @Arg('first', () => Int) first: number,
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string,
    @Ctx() context?: GraphQLContext,
    @Info() info?: GraphQLResolveInfo
  ): Promise<RecentlyVotedProducts> {
    const { startsAt, endsAt, entries } = await this.getRecentlyVotedProductsUseCase.execute(
      first,
      context?.requestScope
    );
    const products = await this.translateProducts(
      entries.map(entry => entry.product),
      locale,
      selectsProductDescription(info, ['entries', 'product'])
    );
    return {
      startsAt,
      endsAt,
      entries: products.map((product, index) => ({ product, voteCount: entries[index].voteCount })),
    };
  }

  @Query(() => ProductActionLinkPage, { name: 'productActionLinks' })
  public async productActionLinks(
    @Arg('role', () => ProductLinkRole) role: ProductLinkRole,
    @Arg('first', () => Int) first: number,
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string,
    @Arg('after', () => ID, { nullable: true }) after?: string
  ): Promise<ProductActionLinkPage> {
    const page = await this.getProductLinksUseCase.discover(role, first, after);
    if (this.normalizeLocale(locale) === 'ko' || page.links.length === 0) return page;

    const names = new Map(page.links.map(link => [link.productId, link.productName]));
    try {
      const translations = await this.translationService.getTranslations({
        entityType: 'Product',
        locale: 'en',
        entries: Array.from(names, ([entityId, koreanValue]) => ({ entityId, field: 'name', koreanValue })),
      });
      return {
        ...page,
        links: page.links.map(link => ({
          ...link,
          productName: translations.get(`${link.productId}:name`) ?? link.productName,
        })),
      };
    } catch (error) {
      console.error('Failed to translate product action link names:', error);
      return page;
    }
  }

  @Query(() => Product, { nullable: true })
  public async product(
    @Arg('id', () => ID) id: string,
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string,
    @Info() info?: GraphQLResolveInfo
  ) {
    const product = await this.getPublishedProductUseCase.execute({ id });

    if (!product) {
      return product;
    }

    return this.translateProduct(product, locale, selectsProductDescription(info));
  }

  @Query(() => Product, { nullable: true })
  public async productBySlug(
    @Arg('slug', () => String) slug: string,
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string,
    @Info() info?: GraphQLResolveInfo
  ) {
    const product = await this.getPublishedProductUseCase.execute({ slug });

    if (!product) {
      return product;
    }

    return this.translateProduct(product, locale, selectsProductDescription(info));
  }

  @Query(() => Int)
  public productsCount() {
    return this.getProductsCountUseCase.execute();
  }

  @Query(() => [Product], { name: 'otherCompanyProducts' })
  public async otherCompanyProducts(
    @Arg('slug', () => String) slug: string,
    @Arg('companyId', () => ID) companyId: string,
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string,
    @Info() info?: GraphQLResolveInfo
  ) {
    const products = await this.productRepository.findOtherPublishedByCompany(
      slug,
      companyId,
      OTHER_COMPANY_PRODUCT_LIMIT
    );
    return this.translateProducts(products, locale, selectsProductDescription(info));
  }

  @Query(() => [Product])
  public async searchProducts(
    @Arg('query', () => String) query: string,
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string,
    @Info() info?: GraphQLResolveInfo
  ) {
    const { published } = await this.findPublishedSearchProducts(query, locale);
    return this.translateProducts(published, locale, selectsProductDescription(info));
  }

  @Query(() => [ProductSearchResult], { name: 'productSearchResults' })
  public async productSearchResults(
    @Arg('query', () => String) query: string,
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string,
    @Info() info?: GraphQLResolveInfo
  ): Promise<ProductSearchResult[]> {
    const includeMatch = !info || selectsFieldPath(info, ['match']);
    const includeCover = !info || selectsFieldPath(info, ['coverScreenshot']);
    const { published, searchable } = await this.findPublishedSearchProducts(query, locale, includeMatch);
    const evidenceById = new Map(searchable.map(hit => [hit.id, hit.searchMatch]));
    const currentSources = new Map(published.map(product => [product.id, product]));
    const [translated, categories] = await Promise.all([
      this.translateProducts(published, locale, selectsProductDescription(info, ['product'])),
      published.some(product => evidenceById.get(product.id)?.field === ProductSearchMatchField.CATEGORY)
        ? this.getCategoriesUseCase.execute().catch(() => this.reportSearchEnrichmentFailure('categories'))
        : [],
    ]);
    const categoryTexts = new Map(
      (categories ?? []).map(category => [category.id, [category.labelKo, category.labelEn, category.slug]])
    );
    return Promise.all(
      translated.map(async product => {
        const evidence = evidenceById.get(product.id);
        const [match, coverScreenshot] = await Promise.all([
          this.confirmSearchMatch(currentSources.get(product.id), evidence, categoryTexts),
          includeCover
            ? this.productRepository
                .findVisualAppCover(product.id, { editorSelected: true })
                .catch(() => this.reportSearchEnrichmentFailure('coverScreenshot'))
            : null,
        ]);
        return { product, match, coverScreenshot };
      })
    );
  }

  private async confirmSearchMatch(
    product: PublishedProduct | undefined,
    evidence: ProductSearchMatch | undefined,
    categoryTexts: ReadonlyMap<string, string[]>
  ): Promise<ProductSearchResult['match']> {
    if (!product || !evidence) return null;
    const { field, sourceText, excerpt } = evidence;
    let sources: readonly (string | null | undefined)[];
    switch (field) {
      case ProductSearchMatchField.NAME:
        sources = [product.name];
        break;
      case ProductSearchMatchField.PREVIOUS_NAME:
        sources = product.previousNames;
        break;
      case ProductSearchMatchField.SUMMARY:
        sources = [product.summary];
        break;
      case ProductSearchMatchField.DESCRIPTION:
        sources = [product.description];
        break;
      case ProductSearchMatchField.TAG: {
        const tags = await this.tags(product).catch(() => this.reportSearchEnrichmentFailure('tags'));
        sources = tags?.map(tag => tag.name) ?? [];
        break;
      }
      case ProductSearchMatchField.CATEGORY:
        sources = product.categoryIds.flatMap(id => categoryTexts.get(id) ?? []);
        break;
    }
    return sources.includes(sourceText) ? { field, excerpt } : null;
  }

  private reportSearchEnrichmentFailure(field: 'categories' | 'tags' | 'coverScreenshot'): null {
    console.error('Public product search enrichment unavailable', field);
    return null;
  }

  private async findPublishedSearchProducts(query: string, locale: string, includeMatch = false) {
    const { hits, outage } = await this.searchIndex(includeMatch ? { query, includeMatch } : { query });
    const indexed = (await this.findPublishedInOrder(hits.map(hit => hit.id))).slice(0, MAX_SEARCH_RESULTS);
    const named =
      indexed.length > 0
        ? await this.includeRegisteredNames(indexed, query)
        : await this.findPublishedProductsByName(query);
    const published = await this.includeTranslatedNames(named, query, this.normalizeLocale(locale));
    if (outage && published.length === 0) throw outage;
    return { published, searchable: hits };
  }

  /** Registered names live in the main database, so callers can still look services up while the index is down. */
  private async searchIndex(
    input: Parameters<SearchProduct['execute']>[0]
  ): Promise<{ hits: Awaited<ReturnType<SearchProduct['execute']>>; outage?: Error }> {
    try {
      return { hits: await this.searchProductUseCase.execute(input) };
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'SEARCH_UNAVAILABLE')) throw error;
      const cause = 'cause' in error && error.cause instanceof Error ? error.cause : error;
      console.error('Product search index unavailable', cause.name);
      return { hits: [], outage: error };
    }
  }

  private async findPublishedInOrder(ids: string[]): Promise<PublishedProduct[]> {
    if (ids.length === 0) return [];
    const products = (await this.getPublishedProductUseCase.execute({ ids })) as (PublishedProduct | null)[];
    return products.filter((product): product is PublishedProduct => Boolean(product));
  }

  /** The index lags behind new and renamed services, so a service registered under the name can be missing. */
  private async includeRegisteredNames(indexed: PublishedProduct[], query: string): Promise<PublishedProduct[]> {
    const name = query.normalize('NFC').trim();
    if (!name) return indexed;
    const indexedIds = new Set(indexed.map(product => product.id));
    const missing = (await this.findRegisteredNames(name)).filter(product => !indexedIds.has(product.id));
    if (missing.length === 0) return indexed;
    this.reportNamesMissedByIndex(missing, name);
    return this.namedFirst([...missing, ...indexed], query).slice(0, MAX_SEARCH_RESULTS);
  }

  private findRegisteredNames(name: string): Promise<PublishedProduct[]> {
    return this.productRepository.findPublishedByRegisteredName(name, MAX_SEARCH_RESULTS).catch((error: unknown) => {
      console.error('Registered product name lookup failed', error instanceof Error ? error.name : typeof error);
      return [];
    });
  }

  private namedFirst(products: readonly PublishedProduct[], query: string): PublishedProduct[] {
    const named = ({ slug, name, previousNames }: PublishedProduct) =>
      matchRegisteredName([slug, name, ...previousNames], query);
    return [...products].sort((a, b) => named(b) - named(a));
  }

  /**
   * The index is not searched by slug, so a service found only by its slug says nothing about the index.
   * Search terms can contain personal text, so only the count is logged.
   */
  private reportNamesMissedByIndex(products: readonly PublishedProduct[], query: string) {
    const comparable = (text: string) => text.normalize('NFC').replace(/\s+/g, '').toLowerCase();
    const matched = products.filter(({ name, previousNames }) =>
      [name, ...previousNames].some(text => comparable(text).includes(comparable(query)))
    ).length;
    if (matched > 0) console.warn('Product search index missed registered names', { matched });
  }

  /** Visitors search for the name their page shows, which the index and the registered names do not hold. */
  private async includeTranslatedNames(products: PublishedProduct[], query: string, locale: 'ko' | 'en') {
    const name = query.normalize('NFC').trim();
    if (locale === 'ko' || !name) return products;
    const matches = await this.translationService
      .findProductsByName({ name, locale, limit: MAX_SEARCH_RESULTS })
      .catch((error: unknown) => {
        if (products.length === 0) throw error;
        console.error('Translated product name lookup failed', error instanceof Error ? error.name : typeof error);
        return [];
      });
    if (matches.length === 0) return products;
    const translated = await this.findPublishedInOrder(matches.map(match => match.entityId));
    const exactIds = new Set(matches.filter(match => match.exact).map(match => match.entityId));
    const ordered = [...translated.filter(product => exactIds.has(product.id)), ...products, ...translated];
    return [...new Map(ordered.map(product => [product.id, product])).values()].slice(0, MAX_SEARCH_RESULTS);
  }

  /** An empty or missing search index returns no hits without an error, so registered names must stay findable. */
  private async findPublishedProductsByName(query: string): Promise<PublishedProduct[]> {
    const name = query.normalize('NFC').trim();
    if (!name) return [];
    const matched = await this.productRepository.findPublishedByName(name, MAX_SEARCH_RESULTS);
    this.reportNamesMissedByIndex(matched, name);
    return matched;
  }

  @Authorized([AuthRole.Admin])
  @Query(() => ProductConnection, {
    description:
      '관리자 서비스 목록. 초안과 공개 중지 서비스를 포함하며 이름·slug 부분 일치 검색과 공개 상태 필터를 함께 적용합니다. `totalCount`는 필터를 적용한 전체 건수이고, 앞으로만 넘기는 목록이라 `hasPreviousPage`는 항상 false입니다. cursor는 같은 검색어·필터·정렬에서만 쓸 수 있습니다.',
  })
  public async adminProducts(
    @Arg('first', () => Int, { nullable: true, description: '한 번에 가져올 개수. 기본 50, 최대 100.' })
    first?: number,
    @Arg('after', () => String, { nullable: true, description: '이전 응답의 `pageInfo.endCursor`.' })
    after?: string,
    @Arg('query', () => String, {
      nullable: true,
      description: '이름 또는 slug 부분 일치 검색어. 앞뒤 공백을 지우고, 비어 있으면 검색하지 않습니다. 최대 100자.',
    })
    query?: string,
    @Arg('status', () => AdminProductStatusGraph, { nullable: true, description: '없으면 모든 상태를 조회합니다.' })
    status?: AdminProductStatusGraph,
    @Arg('sort', () => AdminListSort, {
      defaultValue: AdminListSort.NEWEST,
      description:
        '`RECENTLY_UPDATED`는 서비스의 마지막 수정 시각(없으면 등록 시각) 기준입니다. 이용 조건과 표시용 구성(링크 아이콘·기능 emoji·흐름 종류와 단계 구성·스크린샷 UI 요소)만 바꾼 저장은 수정 시각을 바꾸지 않습니다.',
    })
    sort: AdminListSort = AdminListSort.NEWEST
  ): Promise<ProductConnection> {
    const filters = { query: adminListQuery(query), status: status ?? undefined, sort };
    const scope = adminListScope('adminProducts', filters);
    const page = await this.getAdminProductPageUseCase.execute({
      ...filters,
      first: adminListPageSize(first),
      after: decodeAdminListCursor(scope, after),
    });
    return createAdminListConnection(scope, page);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => ProductConnection)
  public async allProducts(
    @Args(() => ConnectionArgs) connectionArgs: ConnectionArgs,
    @Arg('pausedOnly', () => Boolean, { nullable: true }) pausedOnly?: boolean
  ): Promise<ProductConnection> {
    const { cursor, limit, type } = Connection.verifyArgs(connectionArgs);
    const decoded = cursor ? Cursor.decode(cursor, ['id'] as const) : undefined;

    const { products, total } = await this.getAllProductsUseCase.execute({
      cursor: decoded,
      limit,
      type,
      pausedOnly,
    });

    return Connection.create({
      totalCount: total,
      nodes: products,
      cursorKeys: ['id'],
      previous: {
        cursor,
        limit,
        type,
      },
    });
  }

  @Query(() => [Product])
  public async publishedProductsForSitemap(
    @Arg('first', () => Int, { defaultValue: 100 }) first: number,
    @Arg('after', () => String, { nullable: true }) after?: string,
    @Arg('lowerBoundId', () => String, { nullable: true })
    lowerBoundId?: string,
    @Arg('upperBoundId', () => String, { nullable: true })
    upperBoundId?: string
  ) {
    const { products } = await this.getPublishedProductsForSitemapUseCase.execute({
      limit: validateListLimit(first, MAX_SITEMAP_LIMIT),
      cursor: after,
      lowerBoundId: lowerBoundId ?? undefined,
      upperBoundId: upperBoundId ?? undefined,
    });
    return products;
  }

  @FieldResolver(() => [Link])
  public async links(@Root() product: ProductRead) {
    return this.getProductLinksUseCase
      .execute({
        productId: product.id,
      })
      .catch(() => this.handleRelationReadFailure(product, 'links'));
  }

  @FieldResolver(() => [Tag])
  public async tags(@Root() product: ProductRead): Promise<Tag[]> {
    const productTag = await this.getProductTagsUseCase.execute({
      productId: product.id,
    });

    return productTag?.tags ?? [];
  }

  @FieldResolver(() => [Screenshot])
  public async screenshots(@Root() product: ProductRead) {
    const screenshots = await this.getProductScreenshotsUseCase
      .execute({ productId: product.id })
      .catch(() => this.handleRelationReadFailure(product, 'screenshots'));
    return product[adminProductRead] ? screenshots.map(withAdminScreenshotScope) : screenshots;
  }

  @FieldResolver(() => [Feature])
  public async features(@Root() product: ProductRead) {
    const features = await this.getProductFeaturesUseCase
      .execute({ productId: product.id })
      .catch(() => this.handleRelationReadFailure(product, 'features'));

    return localizeProductFeatures(
      this.translationService,
      product.id,
      this.normalizeLocale(product.locale ?? 'ko'),
      features
    );
  }

  @Authorized([AuthRole.Admin])
  @FieldResolver(() => [Feature], { name: 'adminFeatures' })
  public async adminFeatures(@Root() product: ProductRead) {
    return this.getProductFeaturesUseCase.execute({ productId: product.id, includeArchived: true }).catch(() => {
      throw new Error('Product features lookup failed');
    });
  }

  private handleRelationReadFailure(product: ProductRead, field: 'links' | 'screenshots' | 'features'): [] {
    const message = `Product ${field} lookup failed`;
    if (product[adminProductRead]) {
      // Keep driver messages and parameters out of GraphQL errors and their telemetry.
      throw new Error(message);
    }
    console.error(message, product.id);
    return [];
  }

  @FieldResolver(() => Company, { nullable: true })
  public ownedCompany(@Root() product: Product) {
    if (!product.ownedCompanyId) {
      return null;
    }

    return this.getCompanyUseCase.execute({ id: product.ownedCompanyId });
  }

  @Authorized([AuthRole.Admin])
  @FieldResolver(() => [Product])
  public async manualAlternatives(@Root() product: Product) {
    const alternatives = await this.getAlternativeProductsUseCase.executeManual({ productId: product.id });
    const products = await Promise.all(
      alternatives.map(alternative => this.getProductUseCase.execute({ id: alternative.alternativeProductId }))
    );
    return products.filter((product): product is DomainProduct => product !== null);
  }

  @Authorized([AuthRole.Admin])
  @FieldResolver(() => ManualAlternativeDescription, { name: 'manualAlternativeDescription', nullable: true })
  public async manualAlternativeDescription(
    @Root() product: Product,
    @Arg('alternativeProductId', () => ID) alternativeProductId: string
  ): Promise<ManualAlternativeDescription | null> {
    const rows = await this.getAlternativeProductsUseCase.executeManual({ productId: product.id });
    const relation = rows.find(row => row.alternativeProductId === alternativeProductId);
    return relation?.description ? { id: relation.id, ...relation.description } : null;
  }

  @Authorized([AuthRole.Admin])
  @FieldResolver(() => ProductAlternativeManagement)
  public async alternativeManagement(@Root() product: Product): Promise<ProductAlternativeManagement> {
    const source = await this.getProductUseCase.execute({ id: product.id, fresh: true });
    const { automatic, exclusions } = await this.getAlternativeProductsUseCase.executeForManagement(product.id, source);
    const [recommended, namedExclusions] = await Promise.all([
      this.getPublishedProductUseCase.execute({ ids: automatic.map(item => item.alternativeProductId) }),
      Promise.all(
        exclusions.map(async ({ alternativeProductId, note }) => ({
          alternativeProductId,
          alternativeProductName: (await this.getProductUseCase.execute({ id: alternativeProductId }))?.name ?? null,
          note,
        }))
      ),
    ]);

    return {
      automatic: recommended.filter((item): item is PublishedProduct => item !== null),
      exclusions: namedExclusions,
    };
  }

  @FieldResolver(() => [Product])
  public async alternatives(@Root() product: ProductRead, @Info() info?: GraphQLResolveInfo) {
    return (await this.readPublicAlternativeProducts(product, selectsProductDescription(info))).map(
      alternative => alternative.product
    );
  }

  @FieldResolver(() => [ProductAlternative], { name: 'alternativeDetails' })
  public async alternativeDetails(
    @Root() product: ProductRead,
    @Info() info?: GraphQLResolveInfo,
    @Arg('manualOnly', () => Boolean, { defaultValue: false }) manualOnly = false
  ): Promise<ProductAlternative[]> {
    if (!(await this.getPublishedProductUseCase.execute({ id: product.id }))) return [];
    const locale = this.normalizeLocale(product.locale ?? 'ko');
    return (
      await this.readPublicAlternativeProducts(
        product,
        selectsProductDescription(info, ['product']),
        manualOnly ? 'manual' : 'all'
      )
    ).map(item => this.toProductAlternative(item, locale));
  }

  @FieldResolver(() => [ProductAlternative], { name: 'migrationAlternatives' })
  public async migrationAlternatives(
    @Root() product: ProductRead,
    @Info() info?: GraphQLResolveInfo
  ): Promise<ProductAlternative[]> {
    if (!(await this.getPublishedProductUseCase.execute({ id: product.id }))) return [];
    const locale = this.normalizeLocale(product.locale ?? 'ko');
    return (
      await this.readPublicAlternativeProducts(product, selectsProductDescription(info, ['product']), 'migration')
    ).map(item => this.toProductAlternative(item, locale));
  }

  private toProductAlternative(
    { product, description }: { product: ProductRead; description: AlternativeProduct['description'] },
    locale: 'ko' | 'en'
  ): ProductAlternative {
    const details = description?.migration;
    const migration =
      locale === 'ko'
        ? (details ?? null)
        : details?.exportFormatEn && details.importFormatEn && details.omissionsEn
          ? {
              exportFormat: details.exportFormatEn,
              importFormat: details.importFormatEn,
              omissions: details.omissionsEn,
              sourceUrl: details.sourceUrl,
              checkedOn: details.checkedOn,
            }
          : null;
    return {
      product,
      reason: (locale === 'en' ? description?.reasonEn : description?.reasonKo) ?? null,
      difference: (locale === 'en' ? description?.differenceEn : description?.differenceKo) ?? null,
      migration,
    };
  }

  private async readPublicAlternativeProducts(
    product: ProductRead,
    includeDescription: boolean,
    selection: 'all' | 'manual' | 'migration' = 'all'
  ) {
    const alternativeProducts =
      selection === 'manual'
        ? await this.getAlternativeProductsUseCase.executePublicManual(product.id)
        : selection === 'migration'
          ? await this.getAlternativeProductsUseCase.executeMigrationAlternatives(product.id)
          : await this.getAlternativeProductsUseCase.execute({ productId: product.id });
    const results = await this.getPublishedProductUseCase.execute({
      ids: alternativeProducts.map(alternative => alternative.alternativeProductId),
    });
    const products = results.filter((product): product is PublishedProduct => product !== null);

    const descriptions = new Map(alternativeProducts.map(row => [row.alternativeProductId, row.description]));
    return (await this.translateProducts(products, product.locale ?? 'ko', includeDescription)).map(product => ({
      product,
      description: descriptions.get(product.id),
    }));
  }

  @FieldResolver(() => Int, { nullable: true })
  public async voteCount(@Root() product: ProductRead) {
    return this.getVoteCountUseCase.execute({ productId: product.id }).catch(error => {
      console.error('Product vote count lookup failed', product.id, error);
      return null;
    });
  }

  @Query(() => ProductConnection)
  public async productsByCategory(
    @Arg('slug', () => String) slug: string,
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string,
    @Arg('first', () => Int, { defaultValue: 24 }) first: number,
    @Arg('after', () => String, { nullable: true }) after?: string,
    @Info() info?: GraphQLResolveInfo
  ) {
    const limit = validateListLimit(first, MAX_LIST_LIMIT);
    const afterId = after ? Cursor.decode(after, ['id'] as const).id : undefined;
    const { products, getTotalCount } = await this.getProductsByCategoryUseCase.execute({
      slug,
      limit: limit + 1,
      afterId,
    });
    return this.productConnection(
      await this.translateProducts(products, locale, selectsProductDescription(info, ['edges', 'node'])),
      getTotalCount,
      limit,
      after
    );
  }

  @Query(() => PublicProductTag, { nullable: true })
  public publicProductTag(@Arg('id', () => ID) id: string) {
    return this.productRepository.findPublicProductTag(id);
  }

  @Query(() => ProductConnection)
  public async productsByTag(
    @Arg('tagId', () => ID) tagId: string,
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string,
    @Arg('first', () => Int, { defaultValue: 24 }) first: number,
    @Arg('after', () => String, { nullable: true }) after?: string,
    @Info() info?: GraphQLResolveInfo
  ) {
    const limit = validateListLimit(first, MAX_LIST_LIMIT);
    const afterId = after ? Cursor.decode(after, ['id'] as const).id : undefined;
    const { products, getTotalCount } = await this.productRepository.findPublishedByTagId(tagId, limit + 1, afterId);
    return this.productConnection(
      await this.translateProducts(products, locale, selectsProductDescription(info, ['edges', 'node'])),
      getTotalCount,
      limit,
      after
    );
  }

  @Query(() => ProductConnection)
  public async visualApps(
    @Arg('first', () => Int, { defaultValue: 24 }) first: number,
    @Arg('after', () => String, { nullable: true }) after?: string,
    @Arg('query', () => String, { nullable: true }) query?: string,
    @Arg('productSlug', () => String, { nullable: true }) productSlug?: string
  ) {
    const normalizedQuery = normalizeVisualQuery(query);
    const limit = validateListLimit(first, MAX_LIST_LIMIT);
    const afterId = after ? Cursor.decode(after, ['id'] as const).id : undefined;
    const { products, total } = await this.productRepository.findVisualApps({
      limit: limit + 1,
      afterId,
      query: normalizedQuery,
      productSlug,
    });
    return this.productConnection(products, total, limit, after);
  }

  @Query(() => [Product], { name: 'visualAppSuggestions' })
  public async visualAppSuggestions(
    @Arg('query', () => String) query: string,
    @Arg('first', () => Int, { defaultValue: MAX_VISUAL_APP_SUGGESTIONS })
    first: number
  ) {
    const limit = validateListLimit(first, MAX_VISUAL_APP_SUGGESTIONS);
    const normalized = normalizeVisualQuery(query);
    if (!normalized) return [];
    const eligibleProductIds = await this.productRepository.findVisualAppIds();
    const { hits: matches, outage } = await this.searchIndex({ query: normalized, limit, eligibleProductIds });
    if (matches.length === 0) {
      const { products } = await this.productRepository.findVisualApps({ limit, query: normalized });
      if (outage && products.length === 0) throw outage;
      return products;
    }

    const matchedIds = new Set(matches.map(match => match.id));
    const eligibleIds = new Set(eligibleProductIds);
    const missingIds = (await this.findRegisteredNames(normalized))
      .map(product => product.id)
      .filter(id => eligibleIds.has(id) && !matchedIds.has(id));
    const ids = [...missingIds, ...matchedIds];
    const apps = await this.productRepository.findVisualAppsByIds(ids);
    const eligibleApps = new Map(apps.map(app => [app.id, app]));
    const suggestions = ids.flatMap(id => eligibleApps.get(id) ?? []);
    return missingIds.length === 0 ? suggestions : this.namedFirst(suggestions, normalized).slice(0, limit);
  }

  private productConnection(
    products: Product[],
    totalCount: number | (() => Promise<number>),
    limit: number,
    after?: string
  ) {
    const edges = products.slice(0, limit).map(node => ({ node, cursor: Cursor.encode(node, ['id'] as const) }));
    return {
      // GraphQL reads this property only when the field survives selection and directives.
      get totalCount() {
        return typeof totalCount === 'function' ? totalCount() : totalCount;
      },
      edges,
      pageInfo: {
        hasNextPage: products.length > limit,
        hasPreviousPage: Boolean(after),
        startCursor: edges[0]?.cursor,
        endCursor: edges[edges.length - 1]?.cursor,
      },
    };
  }

  @FieldResolver(() => Screenshot, { nullable: true })
  public async coverScreenshot(@Root() product: ProductRead) {
    const screenshot = await this.productRepository.findVisualAppCover(product.id);
    return product[adminProductRead] ? withAdminScreenshotScope(screenshot) : screenshot;
  }

  @FieldResolver(() => [Screenshot])
  public async previewScreenshots(@Root() product: ProductRead) {
    const screenshots = await this.productRepository.findVisualAppPreviews(product.id);
    return product[adminProductRead] ? screenshots.map(withAdminScreenshotScope) : screenshots;
  }

  @FieldResolver(() => Int)
  public screenshotCount(@Root() product: Product) {
    return this.productRepository.countVisualAppScreenshots(product.id);
  }

  @FieldResolver(() => Boolean)
  public hasAlternatives(@Root() product: Product) {
    return this.productRepository.hasPublishedAlternatives(product.id);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => Product, { nullable: true })
  public async tempProductBySlug(
    @Arg('slug', () => String) slug: string,
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string,
    @Info() info?: GraphQLResolveInfo
  ) {
    const product = await this.getProductUseCase.execute({ slug });

    if (!product) {
      return product;
    }

    // The error policy follows this authorized root even in an operation with public reads.
    return {
      ...(await this.translateProduct(product, locale, selectsProductDescription(info))),
      [adminProductRead]: true,
    } satisfies ProductRead;
  }
}
