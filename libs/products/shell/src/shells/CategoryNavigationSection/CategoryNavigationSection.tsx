'use client';

import { gql } from '@apollo/client';
import { useSuspenseQuery } from '@apollo/client/react';
import { AnalyticsEvents, track } from '@darun/analytics-client';
import { ChevronRight, SectionHeader, SectionWrapper } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { ProductSectionContent } from '../../components/ProductSectionContent';

const CATEGORIES_QUERY = gql`
  query CategoriesOnCategoryNavigationSection($first: Int!, $locale: String!) {
    categories(first: $first, locale: $locale) {
      id
      slug
      labelKo
      labelEn
    }
  }
`;

type Category = { id: string; slug: string; labelKo: string; labelEn: string };
type CategoriesQueryResult = { categories?: Category[] | null };

export const CategoryNavigationSection = () => {
  const t = useTranslations();
  const locale = useLocale();
  const { data, error, refetch } = useSuspenseQuery<CategoriesQueryResult>(CATEGORIES_QUERY, {
    variables: { first: 8, locale },
    fetchPolicy: 'network-only',
    errorPolicy: 'all',
  });

  const categories = (data?.categories ?? []).slice(0, 8);

  return (
    <SectionWrapper background="white" spacing="sm">
      <div className="flex w-full flex-col gap-5 md:gap-6">
        <SectionHeader
          title={t('home.category.title')}
          moreLink={
            <Link
              href={`/${locale}/categories`}
              className="group inline-flex min-h-11 items-center gap-1 rounded-lg px-2 -mr-2 text-sm font-semibold text-muted-foreground transition-colors duration-200 ease-out hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 motion-reduce:transition-none"
            >
              <span>{t('home.category.more')}</span>
              <ChevronRight
                size={16}
                aria-hidden="true"
                className="shrink-0 transition-transform duration-200 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none"
              />
            </Link>
          }
        />
        <ProductSectionContent error={error} refetch={refetch}>
          {categories.length > 0 ? (
            <div role="group" aria-label={t('home.category.title')} className="flex flex-wrap gap-2.5 md:gap-3">
              {categories.map(category => (
                <Link
                  key={category.id}
                  href={`/${locale}/categories/${encodeURIComponent(category.slug)}`}
                  onClick={() =>
                    track(AnalyticsEvents.CATEGORY_CHIP_CLICKED, {
                      categorySlug: category.slug,
                      source: 'home-bar',
                    })
                  }
                  className="inline-flex min-h-10 max-w-full items-center rounded-full border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors duration-150 hover:border-border-strong hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2"
                >
                  <span className="[overflow-wrap:anywhere]">
                    {locale === 'ko' ? category.labelKo : category.labelEn}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t('home.category.empty')}</p>
          )}
        </ProductSectionContent>
      </div>
    </SectionWrapper>
  );
};
