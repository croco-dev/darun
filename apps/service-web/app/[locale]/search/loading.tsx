'use client';

import { ProductCardSkeleton } from '@darun/products-shell';
import { SearchProductListSkeleton } from '@darun/search-shell';
import { Breadcrumb, ContentArea, Skeleton } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useSearchParams } from '@darun/utils-router';
import { useTranslations } from 'next-intl';

export default function Loading() {
  const t = useTranslations('Common');
  const hasQuery = !!useSearchParams().get('query')?.trim();

  // Without a query the search page shows its own large search field and hides the header one.
  if (!hasQuery) {
    return (
      <Layout hideHeaderSearch>
        <main
          data-testid="loading-search-start"
          className="flex min-h-[calc(100vh-4rem)] w-full flex-col"
          aria-busy="true"
          aria-live="polite"
          aria-label={t('loading')}
        >
          <ContentArea className="flex flex-col gap-8 pt-5 pb-12 sm:pt-6 sm:pb-16 md:gap-10 md:pt-8 md:pb-20">
            <Breadcrumb
              aria-hidden="true"
              items={[
                { label: <Skeleton className="h-4 w-8 rounded-md" /> },
                { label: <Skeleton className="h-4 w-20 rounded-md" /> },
              ]}
            />
            <div className="flex flex-col gap-5">
              <Skeleton className="h-8 w-40 rounded-lg sm:h-9 md:h-10" />
              <Skeleton className="h-14 w-full max-w-2xl rounded-2xl" />
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:gap-5" aria-hidden="true">
              {Array.from({ length: 8 }).map((_, i) => (
                <ProductCardSkeleton key={String(i)} ranked />
              ))}
            </div>
          </ContentArea>
        </main>
      </Layout>
    );
  }

  return (
    <Layout>
      <main
        data-testid="loading-search-results"
        className="flex min-h-[calc(100vh-4rem)] w-full flex-col"
        aria-busy="true"
        aria-live="polite"
        aria-label={t('loading')}
      >
        <ContentArea className="flex flex-col gap-6 pt-5 pb-12 sm:pt-6 sm:pb-16 md:gap-8 md:pt-8 md:pb-20">
          <Breadcrumb
            aria-hidden="true"
            items={[
              { label: <Skeleton className="h-4 w-8 rounded-md" /> },
              { label: <Skeleton className="h-4 w-12 rounded-md" /> },
              { label: <Skeleton className="h-4 w-20 rounded-md" /> },
            ]}
          />
          <SearchProductListSkeleton />
        </ContentArea>
      </main>
    </Layout>
  );
}
