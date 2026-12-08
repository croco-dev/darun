'use client';

import { ProductCardSkeleton } from '@darun/products-shell';
import {
  CategoryShortcutGrid,
  PopularQueriesStripe,
  SearchProductResult,
  TrendingProductPreview,
} from '@darun/search-shell';
import { Breadcrumb, ContentArea, PageHeading, SectionHeader, Skeleton } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useLocale, useTranslations } from 'next-intl';
import { normalizeSearchQuery } from './normalizeSearchQuery';

type Props = { searchParams: { [key: string]: string | string[] | undefined } };

export function SearchProductPage({ searchParams }: Props) {
  const t = useTranslations('Search');
  const locale = useLocale();
  const isKo = locale === 'ko';
  const query = normalizeSearchQuery(searchParams.query);

  if (!query) {
    return (
      <Layout>
        <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col bg-gradient-to-b from-surface-50/60 via-white to-white">
          <ContentArea className="flex flex-col gap-8 pt-5 pb-12 sm:pt-6 sm:pb-16 md:gap-10 md:pt-8 md:pb-20">
            <Breadcrumb
              touchTarget
              data-testid="breadcrumb-search-empty"
              ariaLabel={isKo ? '탐색 경로' : 'Breadcrumb'}
              items={[
                { label: isKo ? '홈' : 'Home', href: `/${locale}` },
                { label: t('page.title'), ariaCurrent: 'page' },
              ]}
            />
            <PageHeading title={t('page.title')} subtitle={t('page.empty.description')} />
            <section className="flex flex-col gap-4 md:gap-5">
              <SectionHeader size="sm" title={t('page.popularQueriesTitle')} />
              <PopularQueriesStripe />
            </section>
            <section className="flex flex-col gap-4 md:gap-5">
              <SectionHeader size="sm" title={t('page.categoriesTitle')} />
              <CategoryShortcutGrid
                fallback={
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:gap-3" aria-hidden="true">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <Skeleton key={String(i)} className="h-15 rounded-xl" />
                    ))}
                  </div>
                }
              />
            </section>
            <section className="flex flex-col gap-4 md:gap-5">
              <SectionHeader size="sm" title={t('page.trendingTitle')} />
              <TrendingProductPreview
                fallback={
                  <div
                    className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:gap-5"
                    aria-hidden="true"
                  >
                    {Array.from({ length: 8 }).map((_, i) => (
                      <ProductCardSkeleton key={String(i)} ranked />
                    ))}
                  </div>
                }
              />
            </section>
          </ContentArea>
        </main>
      </Layout>
    );
  }

  return (
    <Layout>
      <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col bg-gradient-to-b from-surface-50/60 via-white to-white">
        <ContentArea className="flex flex-col gap-6 pt-5 pb-12 sm:pt-6 sm:pb-16 md:gap-8 md:pt-8 md:pb-20">
          <Breadcrumb
            touchTarget
            data-testid="breadcrumb-search-result"
            ariaLabel={isKo ? '탐색 경로' : 'Breadcrumb'}
            items={[
              { label: isKo ? '홈' : 'Home', href: `/${locale}` },
              {
                label: t('page.title'),
                href: `/${locale}/search/product`,
              },
              { label: `‘${query}’`, ariaCurrent: 'page' },
            ]}
          />
          <PageHeading title={t('page.resultTitle', { query })} />
          <SearchProductResult query={query} />
        </ContentArea>
      </main>
    </Layout>
  );
}
