'use client';

import { Breadcrumb, ContentArea, Skeleton } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useTranslations } from 'next-intl';

export default function Loading() {
  const t = useTranslations('Common');

  return (
    <Layout>
      <main className="flex w-full flex-col" aria-busy="true" aria-live="polite" aria-label={t('loading')}>
        <ContentArea className="flex flex-col gap-6 pt-5 pb-16 sm:pt-6 md:gap-8 md:pt-8 md:pb-24">
          <Breadcrumb
            aria-hidden="true"
            items={[
              { label: <Skeleton className="h-4 w-10 rounded-md" /> },
              { label: <Skeleton className="h-4 w-24 rounded-md" /> },
              { label: <Skeleton className="h-4 w-20 rounded-md" /> },
            ]}
          />
          <Skeleton className="h-8 w-56 rounded-lg sm:h-9" />
          <div className="flex flex-col gap-4 md:gap-5">
            <div className="flex flex-col gap-5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={String(i)} className="rounded-card-lg border border-border bg-background p-5 shadow-card">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <Skeleton className="h-12 w-12 rounded-xl shrink-0" />
                      <div className="flex flex-col gap-1.5 flex-1 min-w-0">
                        <Skeleton className="h-5 w-36 rounded" />
                        <Skeleton className="h-4 w-full max-w-sm rounded" />
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <Skeleton className="h-5 w-16 rounded-md" />
                        </div>
                      </div>
                    </div>
                    <Skeleton className="h-9 w-24 rounded-xl shrink-0" />
                  </div>
                </div>
              ))}
              <div className="flex justify-center pt-2">
                <Skeleton className="h-10 w-44 rounded-xl" />
              </div>
            </div>
          </div>
        </ContentArea>
      </main>
    </Layout>
  );
}
