'use client';

import { gql } from '@apollo/client';
import { useSuspenseQuery } from '@apollo/client/react';
import { AnalyticsEvents, track } from '@darun/analytics-client';
import { ChevronRight, EmptyState, SectionHeader, SectionWrapper, TrendingUp } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useLocale, useTranslations } from 'next-intl';
import { ProductCard } from '../../components/ProductCard';
import { ProductSectionContent } from '../../components/ProductSectionContent';

const TRENDING_PRODUCTS_QUERY = gql`
  query TrendingProductsOnTrendingProductSection($locale: String!) {
    rankedProducts(first: 8, locale: $locale) {
      id
      name
      slug
      logoUrl
      summary
      voteCount
      tags {
        id
        name
      }
    }
  }
`;

type TrendingProduct = {
  id: string;
  name: string;
  slug: string;
  logoUrl?: string | null;
  summary?: string | null;
  voteCount: number | null;
  tags: Array<{
    id: string;
    name: string;
  }>;
};

type TrendingProductsQueryData = {
  rankedProducts?: TrendingProduct[] | null;
};

type TrendingProductsViewProps = {
  products: TrendingProduct[];
  title: string;
  subtitle: string;
  moreLabel: string;
  emptyLabel: string;
  rankingMoreHref: string;
  locale: string;
  error?: Error;
  refetch: () => Promise<unknown>;
};

function useTrendingProducts(): TrendingProductsViewProps {
  const locale = useLocale();
  const t = useTranslations('home');
  const { data, error, refetch } = useSuspenseQuery<TrendingProductsQueryData>(TRENDING_PRODUCTS_QUERY, {
    fetchPolicy: 'network-only',
    errorPolicy: 'all',
    variables: {
      locale,
    },
  });

  return {
    products: data?.rankedProducts ?? [],
    title: t('trending.title'),
    subtitle: t('trending.description'),
    moreLabel: t('trending.more'),
    emptyLabel: t('trending.empty'),
    rankingMoreHref: `/${locale}/ranking`,
    locale,
    error,
    refetch,
  };
}

const TrendingProductsView = ({
  products,
  title,
  subtitle,
  moreLabel,
  emptyLabel,
  rankingMoreHref,
  locale,
  error,
  refetch,
}: TrendingProductsViewProps) => {
  return (
    <SectionWrapper background="white" spacing="md" className="border-t border-dark-100/70">
      <div className="flex flex-col gap-5 md:gap-6">
        <SectionHeader
          title={title}
          subtitle={subtitle}
          moreLink={
            <Link
              href={rankingMoreHref}
              className="group inline-flex min-h-11 items-center gap-1 rounded-lg px-2 -mr-2 text-sm font-semibold text-muted-foreground transition-colors duration-200 ease-out hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 motion-reduce:transition-none"
            >
              <span>{moreLabel}</span>
              <ChevronRight
                size={16}
                aria-hidden="true"
                className="shrink-0 transition-transform duration-200 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none"
              />
            </Link>
          }
        />
        <ProductSectionContent error={error} refetch={refetch}>
          {products.length === 0 ? (
            <div className="rounded-card-lg border border-dashed border-border bg-muted/50">
              <EmptyState size="sm" titleAs="p" icon={<TrendingUp size={18} aria-hidden="true" />} title={emptyLabel} />
            </div>
          ) : (
            <div
              role="group"
              aria-label={title}
              className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 lg:gap-5"
            >
              {products.map((product, index) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  rank={index + 1}
                  href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=trending`}
                  source="trending"
                  onClick={() =>
                    track(AnalyticsEvents.RANKED_PRODUCT_CLICKED, {
                      productSlug: product.slug,
                      source: 'trending',
                    })
                  }
                />
              ))}
            </div>
          )}
        </ProductSectionContent>
      </div>
    </SectionWrapper>
  );
};

export const TrendingProductSection = bind(useTrendingProducts, TrendingProductsView);
