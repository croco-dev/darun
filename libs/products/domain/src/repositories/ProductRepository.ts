import { Token } from 'typedi';
import { Product } from '../entities/Product';
import type { ProductScreenshot } from '../entities/ProductScreenshot';

export type RecentProductPosition = { publishedAt: string; id: string };

/** What a public service needs to compete for a place in a list before the list reads whole services. */
export type PublishedCandidate = Pick<Product, 'id' | 'publishedAt'>;

export type AdminProductStatus = 'DRAFT' | 'PUBLISHED' | 'PAUSED';
export type AdminProductPosition = { readonly at: string; readonly id: string };
export type AdminProductPageQuery = {
  readonly first: number;
  readonly after?: AdminProductPosition;
  readonly query?: string;
  readonly status?: AdminProductStatus;
  readonly sort: 'NEWEST' | 'RECENTLY_UPDATED';
};
export type AdminProductPage = {
  readonly items: readonly { readonly node: Product; readonly position: AdminProductPosition }[];
  readonly hasNextPage: boolean;
  readonly totalCount: number;
};

export interface ProductRepository {
  publishById(id: string, reviewToken?: string): Promise<Product>;
  /** Company association is not canonical content; preserve other fields without collecting evidence. */
  registerCompanyById(id: string, companyId: string): Promise<Product>;
  updateById(id: string, modifier: (product: Product) => Product, editorId?: string): Promise<Product>;
  replaceCategoryIds(id: string, categoryIds: string[], expectedCategoryIds: string[]): Promise<string[]>;
  findAllByBeforeIdAndLimit(limit: number, id?: string, pausedOnly?: boolean): Promise<Product[]>;
  findAllByAfterIdAndLimit(limit: number, id?: string, pausedOnly?: boolean): Promise<Product[]>;
  findAdminPage(query: AdminProductPageQuery): Promise<AdminProductPage>;
  findPublishedByAfterIdAndLimit(
    limit: number,
    id?: string,
    range?: { lowerBoundId?: string; upperBoundId?: string }
  ): Promise<Product[]>;
  findTopNSortByPublishedAtDesc(n: number): Promise<Product[]>;
  findRecentPublishedPage(
    limit: number,
    after?: RecentProductPosition
  ): Promise<{ product: Product; position: RecentProductPosition }[]>;
  findNewestPublishedCandidates(limit: number): Promise<PublishedCandidate[]>;
  /** Only public products come back, in no particular order. */
  findPublishedCandidatesByIds(ids: string[]): Promise<PublishedCandidate[]>;
  findPublishedByIds(ids: string[]): Promise<(Product | null)[]>;
  /** Partial match on name, slug, or previous name; exact and prefix matches come first. */
  findPublishedByName(query: string, limit: number): Promise<Product[]>;
  /** Services whose name, slug, or previous name is the query apart from spacing; the very name comes first. */
  findPublishedByRegisteredName(query: string, limit: number): Promise<Product[]>;
  findPublishedOneById(id: string): Promise<Product | null>;
  findOneBySlug(slug: string): Promise<Product | null>;
  findOneById(id: string): Promise<Product | null>;
  findOneFreshById(id: string): Promise<Product | null>;
  findPublishedOneBySlug(slug: string): Promise<Product | null>;
  findOtherPublishedByCompany(slug: string, companyId: string, limit: number): Promise<Product[]>;
  findPublishedByCategoryId(categoryId: string, limit: number, afterId?: string): Promise<Product[]>;
  countPublishedByCategoryId(categoryId: string): Promise<number>;
  findPublicProductTag(id: string): Promise<{ id: string; name: string } | null>;
  findPublishedByTagId(
    tagId: string,
    limit: number,
    afterId?: string
  ): Promise<{ products: Product[]; getTotalCount: () => Promise<number> }>;
  findVisualApps(params: {
    limit: number;
    afterId?: string;
    query?: string;
    productSlug?: string;
  }): Promise<{ products: Product[]; total: number }>;
  findVisualAppIds(): Promise<string[]>;
  findVisualAppsByIds(ids: string[]): Promise<Product[]>;
  findVisualAppPreviews(productId: string): Promise<ProductScreenshot[]>;
  findVisualAppCover(productId: string, options?: { editorSelected?: boolean }): Promise<ProductScreenshot | null>;
  countVisualAppScreenshots(productId: string): Promise<number>;
  hasPublishedAlternatives(productId: string): Promise<boolean>;
  findPublishedByCategoryIdAndLimit(categoryId: string, limit: number): Promise<Product[]>;
  /** The newest published products of every tag the product carries, the product itself included. */
  findPublishedSharingTags(productId: string, limitPerTag: number): Promise<PublishedCandidate[]>;
  countPublishedAll(): Promise<number>;
  countAll(pausedOnly?: boolean): Promise<number>;
  insert(values: Product, officialSite?: { url: string; hostname: string }): Promise<Product | null>;
}

export const ProductRepositoryToken = new Token<ProductRepository>('ProductRepository');

export const PRODUCT_ALTERNATIVE_CANDIDATE_LIMITS = { perCategory: 30, perTag: 50 } as const;
