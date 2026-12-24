'use client';

import { CategoryNavigationSkeleton, RecentProductSkeleton, TrendingProductSkeleton } from '@darun/products-shell';
import { ContentArea, Skeleton } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useTranslations } from 'next-intl';

export default function Loading() {
  const t = useTranslations('Common');

  // The home page hides the header search behind its own hero search, so the loading screen does too.
  return (
    <Layout hideHeaderSearch>
      <main className="flex flex-col" aria-busy="true" aria-live="polite" aria-label={t('loading')}>
        <section className="border-b border-border bg-background">
          <ContentArea className="flex flex-col gap-6 pb-10 pt-10 sm:pb-12 sm:pt-14 md:gap-8 md:pb-14 md:pt-16">
            <div className="flex max-w-3xl flex-col gap-3">
              <Skeleton className="h-9 w-4/5 rounded-lg sm:h-11 md:h-14" />
              <Skeleton className="h-9 w-3/5 rounded-lg sm:h-11 md:hidden" />
            </div>
            <Skeleton className="h-14 w-full max-w-2xl rounded-2xl" />
          </ContentArea>
        </section>

        <CategoryNavigationSkeleton />
        <TrendingProductSkeleton />
        <RecentProductSkeleton />
      </main>
    </Layout>
  );
}
