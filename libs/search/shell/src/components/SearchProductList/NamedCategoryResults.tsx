'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { AnalyticsEvents, track } from '@darun/analytics-client';
import { ProductCard } from '@darun/products-shell';
import { NamedCategoryProductsOnSearchDocument } from '@darun/provider-graphql';
import { buttonVariants } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { SearchProductListSkeleton } from '../SearchProductListSkeleton';
import { SearchResultFailure } from '../SearchResultFailure';

gql`
  query NamedCategoryProductsOnSearch($slug: String!, $locale: String!) {
    productsByCategory(slug: $slug, locale: $locale, first: 8) {
      totalCount
      edges {
        node {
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
    }
  }
`;

type NamedCategory = { slug: string; labelKo: string; labelEn: string };

/**
 * Answers a query that names a category instead of a service with the services of that category.
 * A category without public services has no answer to give, so `noResults` takes its place.
 */
export function NamedCategoryResults({
  category,
  noResults,
}: Readonly<{ category: NamedCategory; noResults: ReactNode }>) {
  const t = useTranslations('Search');
  const locale = useLocale();
  const { data, loading, error, refetch } = useQuery(NamedCategoryProductsOnSearchDocument, {
    variables: { slug: category.slug, locale },
  });
  const name = locale === 'ko' ? category.labelKo : category.labelEn;
  const products = data?.productsByCategory.edges.map(edge => edge.node) ?? [];

  if (loading) return <SearchProductListSkeleton />;
  if (data?.productsByCategory.totalCount === 0) return noResults;

  return (
    <section className="flex flex-col gap-4" aria-labelledby="search-named-category">
      <h2 id="search-named-category" className="text-base font-semibold text-foreground">
        {t('list.category.title', { name })}
      </h2>
      {error && <SearchResultFailure retry={() => void refetch()} />}
      {products.length > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 lg:gap-5">
          {products.map(product => (
            <ProductCard
              key={product.id}
              product={product}
              href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=search`}
              source="search"
              compareSource="search"
              showCategory={false}
            />
          ))}
        </div>
      )}
      <Link
        href={`/${locale}/categories/${encodeURIComponent(category.slug)}`}
        className={buttonVariants({ variant: 'shadow', color: 'secondary', size: 'md', className: 'self-center' })}
        onClick={() =>
          track(AnalyticsEvents.CATEGORY_CHIP_CLICKED, { categorySlug: category.slug, source: 'empty-grid' })
        }
      >
        {data
          ? t('list.category.viewAll', { count: data.productsByCategory.totalCount })
          : t('list.empty.openCategory', { name })}
      </Link>
    </section>
  );
}
