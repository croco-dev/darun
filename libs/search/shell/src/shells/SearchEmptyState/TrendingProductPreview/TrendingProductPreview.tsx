'use client';

import { useSuspenseQuery } from '@apollo/client/react';
import { AnalyticsEvents, track } from '@darun/analytics-client';
import { ProductCard, ProductSectionContent } from '@darun/products-shell';
import { CompactTrendingPreviewForSearchProductListDocument } from '@darun/provider-graphql';
import { EmptyState, TrendingUp } from '@darun/ui';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense, useId, type ReactNode } from 'react';

export function TrendingProductPreview({ fallback }: { fallback: ReactNode }) {
  const requestId = useId();
  return (
    <Suspense fallback={fallback}>
      <TrendingProducts requestId={requestId} />
    </Suspense>
  );
}

function TrendingProducts({ requestId }: { requestId: string }) {
  const locale = useLocale();
  const t = useTranslations('Search');
  const { data, error, refetch } = useSuspenseQuery(CompactTrendingPreviewForSearchProductListDocument, {
    fetchPolicy: 'no-cache',
    errorPolicy: 'all',
    queryKey: requestId,
    context: { queryDeduplication: false },
    variables: { first: 8, locale },
  });

  const products = data?.rankedProducts ?? [];

  if (error) {
    return (
      <div data-testid="trending-preview">
        <ProductSectionContent error={error} refetch={refetch}>
          {null}
        </ProductSectionContent>
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div data-testid="trending-preview">
        <div className="rounded-card-lg border border-dashed border-border bg-muted/50">
          <EmptyState
            size="sm"
            titleAs="p"
            icon={<TrendingUp size={18} aria-hidden="true" />}
            title={t('page.trendingEmpty')}
          />
        </div>
      </div>
    );
  }

  return (
    <div data-testid="trending-preview">
      <div
        role="group"
        aria-label={t('page.trendingTitle')}
        className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:gap-5"
      >
        {products.slice(0, 8).map((product, index) => (
          <ProductCard
            key={product.id}
            product={product}
            rank={index + 1}
            href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=trending`}
            source="search-empty"
            onClick={() =>
              track(AnalyticsEvents.RANKED_PRODUCT_CLICKED, {
                productSlug: product.slug,
                source: 'search-empty-trending',
              })
            }
          />
        ))}
      </div>
    </div>
  );
}
