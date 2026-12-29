export const AnalyticsEvents = {
  PRODUCT_DETAIL_VIEWED: 'product_detail_viewed',
  SEARCH_PERFORMED: 'search_performed',
  CATEGORY_CHIP_CLICKED: 'category_chip_clicked',
  RELATED_PRODUCT_CLICKED: 'related_product_clicked',
  RANKED_PRODUCT_CLICKED: 'ranked_product_clicked',
  COMPARE_CTA_CLICKED: 'compare_cta_clicked',
} as const;

export type ProductDetailViewedPayload = {
  productSlug: string;
  source: ProductDiscoverySource;
};

export type SearchPerformedPayload = {
  query: string;
  resultCount: number;
};

export type CategoryChipClickedPayload = {
  categorySlug: string;
  source: 'home-bar' | 'empty-grid' | 'search-results';
};

export type EmptySearchStripeClickedPayload = {
  queryText: string;
};

export type RelatedProductClickedPayload = {
  fromSlug: string;
  toSlug: string;
  position: number;
};

export type RankedProductClickedPayload = {
  productSlug: string;
  source: 'ranking' | 'trending' | 'search-empty-trending';
};

const PRODUCT_DISCOVERY_SOURCES = [
  'trending',
  'search',
  'related',
  'category',
  'tag',
  'empty-stripe',
  'recent',
  'ranking',
  'compare',
  'feature-discovery',
  'companion',
  'company',
  'magazine',
  'releases',
  'work-examples',
  'goal',
  'resume',
  'discontinuation-notice',
] as const;

export type ProductDiscoverySource = (typeof PRODUCT_DISCOVERY_SOURCES)[number];

export type ProductAttributionSource = ProductDiscoverySource | 'direct';

export function normalizeProductAttributionSource(rawFrom: string | null | undefined): ProductAttributionSource {
  return PRODUCT_DISCOVERY_SOURCES.find(source => source === rawFrom) ?? 'direct';
}

export type CompareCtaClickedPayload = {
  productSlug: string;
  action: 'add' | 'remove' | 'navigate';
  source: ProductAttributionSource;
  compareCount: number;
  targetSlug?: string;
};
