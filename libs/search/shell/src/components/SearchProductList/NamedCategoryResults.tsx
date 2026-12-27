'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { AnalyticsEvents, track } from '@darun/analytics-client';
import { ProductCard } from '@darun/products-shell';
import { NamedCategoryProductsOnSearchDocument } from '@darun/provider-graphql';
import { buttonVariants } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { SearchProductListSkeleton } from '../SearchProductListSkeleton';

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

/** Answers a query that names a category instead of a service with the services of that category. */
export function NamedCategoryResults({ category }: Readonly<{ category: NamedCategory }>) {
  const t = useTranslations('Search');
  const locale = useLocale();
  const { data, loading } = useQuery(NamedCategoryProductsOnSearchDocument, {
    variables: { slug: category.slug, locale },
  });
  const name = locale === 'ko' ? category.labelKo : category.labelEn;
  const products = data?.productsByCategory.edges.map(edge => edge.node) ?? [];

  if (loading) return <SearchProductListSkeleton />;

  return (
    <section className="flex flex-col gap-4" aria-labelledby="search-named-category">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="search-named-category" className="text-base font-semibold text-foreground">
          {data
            ? t('list.category.title', { name, count: data.productsByCategory.totalCount })
            : t('list.category.titleOnly', { name })}
        </h2>
        <Link
          href={`/${locale}/categories/${encodeURIComponent(category.slug)}`}
          className={buttonVariants({ variant: 'shadow', color: 'secondary', size: 'sm' })}
          onClick={() =>
            track(AnalyticsEvents.CATEGORY_CHIP_CLICKED, { categorySlug: category.slug, source: 'empty-grid' })
          }
        >
          {t('list.empty.openCategory', { name })}
        </Link>
      </div>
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
    </section>
  );
}
