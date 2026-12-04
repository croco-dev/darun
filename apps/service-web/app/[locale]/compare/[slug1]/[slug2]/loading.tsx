'use client';

import { ChevronRight, ContentArea, Skeleton } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useTranslations } from 'next-intl';

export default function Loading() {
  const t = useTranslations('Common');

  return (
    <Layout>
      <main
        className="flex min-h-[calc(100vh-4rem)] w-full flex-col bg-gradient-to-b from-surface-50/60 via-white to-white"
        aria-busy="true"
        aria-live="polite"
        aria-label={t('loading')}
      >
        <ContentArea className="flex flex-col gap-6 pt-5 pb-12 sm:pt-6 sm:pb-16 md:gap-8 md:pt-8 md:pb-20">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <Skeleton className="h-4 w-8 rounded-md" />
            <ChevronRight size={12} className="shrink-0 text-dark-400 stroke-[2.25] select-none" />
            <Skeleton className="h-4 w-20 rounded-md" />
          </div>

          <Skeleton className="h-8 w-64 rounded-lg sm:h-9 sm:w-80" />

          <div className="overflow-hidden rounded-card-xl border border-dark-150 bg-white shadow-card">
            <div className="grid grid-cols-2 divide-x divide-dark-150/80 border-b border-dark-150/80 bg-surface-100/95 backdrop-blur-md p-3.5 sm:p-4 md:p-5 shadow-2xs">
              <div className="flex items-center gap-2.5 pr-3 sm:pr-4 md:pr-5">
                <Skeleton className="h-10 w-10 shrink-0 rounded-xl sm:h-12 sm:w-12" />
                <Skeleton className="h-5 w-28 rounded" />
              </div>
              <div className="flex items-center gap-2.5 pl-3 sm:pl-4 md:pl-5">
                <Skeleton className="h-10 w-10 shrink-0 rounded-xl sm:h-12 sm:w-12" />
                <Skeleton className="h-5 w-28 rounded" />
              </div>
            </div>

            {Array.from({ length: 4 }).map((_, i) => (
              <div key={String(i)} className={`p-4 md:p-5 ${i === 3 ? '' : 'border-b border-dark-150/70'}`}>
                <Skeleton className="mb-2 h-3.5 w-16 rounded" />
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-0 md:divide-x md:divide-dark-150/70">
                  <div className="md:pr-5">
                    {i === 1 ? (
                      <Skeleton className="h-6 w-16 rounded-full" />
                    ) : (
                      <Skeleton className="h-4 w-4/5 rounded" />
                    )}
                  </div>
                  <div className="border-t border-dark-100/70 pt-2.5 md:border-0 md:pt-0 md:pl-5">
                    {i === 1 ? (
                      <Skeleton className="h-6 w-16 rounded-full" />
                    ) : (
                      <Skeleton className="h-4 w-3/4 rounded" />
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </ContentArea>
      </main>
    </Layout>
  );
}
