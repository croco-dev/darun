'use client';

import { Breadcrumb, ContentArea, Skeleton } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useTranslations } from 'next-intl';

export default function Loading() {
  const t = useTranslations('Common');

  return (
    <Layout>
      <ContentArea
        as="main"
        className="flex flex-col gap-6 py-8 sm:gap-8 sm:py-12"
        aria-busy="true"
        aria-label={t('loading')}
      >
        <Breadcrumb
          aria-hidden="true"
          items={[
            { label: <Skeleton className="h-4 w-8 rounded-md" /> },
            { label: <Skeleton className="h-4 w-16 rounded-md" /> },
          ]}
        />
        <Skeleton className="h-8 w-40 rounded-lg sm:h-9" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={String(i)}
              className="flex flex-col overflow-hidden rounded-card-lg border border-border bg-background shadow-card"
            >
              <Skeleton className="aspect-video w-full" />
              <div className="flex flex-col gap-2.5 p-4 md:p-5">
                <Skeleton className="h-5 w-4/5 rounded" />
                <Skeleton className="h-4 w-full rounded" />
                <Skeleton className="h-4 w-2/3 rounded" />
              </div>
            </div>
          ))}
        </div>
      </ContentArea>
    </Layout>
  );
}
