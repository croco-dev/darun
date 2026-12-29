'use client';

import { ProductCardSkeleton } from '@darun/products-shell';
import {
  CategoriesMoreLink,
  CategoryShortcutGrid,
  OfficialUrlSearch,
  SearchResults,
  TrendingProductPreview,
} from '@darun/search-shell';
import { Breadcrumb, ContentArea, PageHeading, SectionHeader, Skeleton, pageFrameClassName } from '@darun/ui';
import {
  Layout,
  normalizeSearchQuery,
  rememberOfficialSearchAddress,
  SearchForm,
  useOfficialSearchAddress,
} from '@darun/ui-layout';
import { useLocale, useTranslations } from 'next-intl';

type Props = { searchParams: { [key: string]: string | string[] | undefined } };

function OfficialSearch({ id }: { id: string }) {
  const address = useOfficialSearchAddress(id);
  return <OfficialUrlSearch initialUrl={address} onSearch={url => rememberOfficialSearchAddress(id, url)} />;
}

export function SearchProductPage({ searchParams }: Props) {
  const t = useTranslations('Search');
  const locale = useLocale();
  const common = useTranslations('Common');
  const query = normalizeSearchQuery(searchParams.query);

  if (typeof searchParams.official === 'string') {
    return (
      <Layout>
        <main className="min-h-[calc(100vh-4rem)] py-8">
          <ContentArea className="grid gap-5">
            <PageHeading size="sm" title={t('page.title')} />
            <OfficialSearch key={searchParams.official} id={searchParams.official} />
          </ContentArea>
        </main>
      </Layout>
    );
  }

  if (!query) {
    return (
      <Layout hideHeaderSearch>
        <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col">
          <ContentArea className={pageFrameClassName}>
            <Breadcrumb
              data-testid="breadcrumb-search-empty"
              locale={locale}
              items={[
                { label: common('home'), href: `/${locale}` },
                { label: t('page.title'), ariaCurrent: 'page' },
              ]}
            />
            <div className="flex flex-col gap-5">
              <PageHeading size="sm" title={t('page.title')} />
              <SearchForm />
            </div>
            <section className="flex flex-col gap-4 md:gap-5">
              <SectionHeader
                size="sm"
                title={t('page.categoriesTitle')}
                moreLink={<CategoriesMoreLink label={t('page.categoriesMore')} />}
              />
              <CategoryShortcutGrid
                fallback={
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:gap-3" aria-hidden="true">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <Skeleton key={String(i)} className="h-11 rounded-xl" />
                    ))}
                  </div>
                }
              />
            </section>
            <TrendingProductPreview
              fallback={
                <div
                  className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:gap-5"
                  aria-hidden="true"
                >
                  {Array.from({ length: 8 }).map((_, i) => (
                    <ProductCardSkeleton key={String(i)} ranked voteCount={false} />
                  ))}
                </div>
              }
            />
          </ContentArea>
        </main>
      </Layout>
    );
  }

  return (
    <Layout>
      <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col">
        <ContentArea className={pageFrameClassName}>
          <Breadcrumb
            data-testid="breadcrumb-search-result"
            locale={locale}
            items={[
              { label: common('home'), href: `/${locale}` },
              {
                label: t('page.title'),
                href: `/${locale}/search/product`,
              },
              { label: `‘${query}’`, ariaCurrent: 'page' },
            ]}
          />
          <PageHeading size="sm" title={t('page.resultTitle', { query })} />
          <SearchResults query={query} />
        </ContentArea>
      </main>
    </Layout>
  );
}
