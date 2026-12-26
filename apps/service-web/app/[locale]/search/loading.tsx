'use client';

import { ProductCardSkeleton } from '@darun/products-shell';
import { SearchProductListSkeleton } from '@darun/search-shell';
import { Breadcrumb, ContentArea, Skeleton, pageFrameClassName } from '@darun/ui';
import { Layout, normalizeSearchQuery } from '@darun/ui-layout';
import { useSearchParams } from '@darun/utils-router';
import { useTranslations } from 'next-intl';

export default function Loading() {
  const t = useTranslations('Common');
  const hasQuery = !!normalizeSearchQuery(useSearchParams().getAll('query'));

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
          <ContentArea className={pageFrameClassName}>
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
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:gap-3" aria-hidden="true">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={String(i)} className="h-11 rounded-xl" />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:gap-5" aria-hidden="true">
              {Array.from({ length: 8 }).map((_, i) => (
                <ProductCardSkeleton key={String(i)} ranked voteCount={false} />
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
        <ContentArea className={pageFrameClassName}>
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
