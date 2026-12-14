'use client';

import { Breadcrumb, ContentArea, Skeleton } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useTranslations } from 'next-intl';

export default function Loading() {
  const t = useTranslations('Common');

  return (
    <Layout>
      <main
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
              { label: <Skeleton className="h-4 w-20 rounded-md" /> },
            ]}
          />

          <Skeleton className="h-8 w-36 rounded-lg sm:h-9 sm:w-44" />

          <div className="overflow-hidden rounded-card-xl border border-border bg-background shadow-card">
            <div className="grid grid-cols-2 divide-x divide-border/80 border-b border-border/80 bg-muted/95 backdrop-blur-md p-3.5 sm:p-4 md:p-5 shadow-2xs">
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
              <div key={String(i)} className={`p-4 md:p-5 ${i === 3 ? '' : 'border-b border-border/70'}`}>
                <Skeleton className="mb-2 h-3.5 w-16 rounded" />
                <div className="grid grid-cols-2 divide-x divide-border">
                  <div className="pr-3 md:pr-5">
                    {i === 1 ? (
                      <Skeleton className="h-6 w-16 rounded-full" />
                    ) : (
                      <Skeleton className="h-4 w-4/5 rounded" />
                    )}
                  </div>
                  <div className="pl-3 md:pl-5">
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
