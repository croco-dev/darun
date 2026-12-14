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
        <ContentArea className="flex max-w-4xl flex-col gap-8 py-10 md:gap-10 md:py-16">
          <Breadcrumb
            aria-hidden="true"
            items={[
              { label: <Skeleton className="h-4 w-8 rounded-md" /> },
              { label: <Skeleton className="h-4 w-16 rounded-md" /> },
            ]}
          />

          <div className="flex flex-col gap-3">
            <Skeleton className="h-6 w-36 rounded-full" />
            <Skeleton className="h-8 w-72 rounded-lg sm:h-9 sm:w-96" />
            <Skeleton className="h-4 w-full max-w-lg rounded" />
          </div>

          <div className="rounded-card-lg border border-border bg-background p-6 shadow-card md:p-8">
            <div className="flex items-start gap-3.5">
              <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-5 w-48 rounded" />
                <Skeleton className="h-4 w-full rounded" />
                <Skeleton className="h-4 w-3/4 rounded" />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-5 md:gap-6" aria-busy="true" aria-live="polite">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={String(i)}
                className="flex flex-col gap-3 rounded-card-lg border border-border bg-background p-6 shadow-card md:p-7"
              >
                <div className="flex items-center gap-3">
                  <Skeleton className="h-7 w-7 shrink-0 rounded-lg" />
                  <Skeleton className="h-6 w-56 rounded" />
                </div>
                <div className="flex flex-col gap-1.5 md:pl-10">
                  <Skeleton className="h-4 w-full rounded" />
                  <Skeleton className="h-4 w-5/6 rounded" />
                </div>
              </div>
            ))}
          </div>
        </ContentArea>
      </main>
    </Layout>
  );
}
