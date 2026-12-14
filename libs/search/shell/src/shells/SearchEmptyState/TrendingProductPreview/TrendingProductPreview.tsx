'use client';

import { useSuspenseQuery } from '@apollo/client/react';
import { AnalyticsEvents, track } from '@darun/analytics-client';
import { ProductCard, ProductSectionContent } from '@darun/products-shell';
import { CompactTrendingPreviewForSearchProductListDocument } from '@darun/provider-graphql';
import { EmptyState, SectionHeader } from '@darun/ui';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense, useId, type ReactNode } from 'react';
import { PopularQueriesStripe } from '../PopularQueriesStripe';

const EXAMPLE_QUERY_COUNT = 3;
const sectionClassName = 'flex flex-col gap-4 md:gap-5';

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
      <TrendingSection title={t('page.trendingTitle')}>
        <ProductSectionContent error={error} refetch={refetch}>
          {null}
        </ProductSectionContent>
      </TrendingSection>
    );
  }

  if (products.length === 0) {
    return (
      <TrendingSection title={t('page.trendingTitle')}>
        <EmptyState size="inline" title={t('page.trendingEmpty')} />
      </TrendingSection>
    );
  }

  return (
    <>
      {/* Search examples are the names of the top-ranked services already shown below. */}
      <section className={sectionClassName}>
        <SectionHeader size="sm" title={t('page.popularQueriesTitle')} />
        <PopularQueriesStripe queries={products.slice(0, EXAMPLE_QUERY_COUNT).map(product => product.name)} />
      </section>
      <TrendingSection title={t('page.trendingTitle')}>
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
      </TrendingSection>
    </>
  );
}

function TrendingSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={sectionClassName}>
      <SectionHeader size="sm" title={title} />
      <div data-testid="trending-preview">{children}</div>
    </section>
  );
}
