'use client';

import { ProductSectionSkeleton } from '@darun/products-shell';
import { Breadcrumb, ContentArea, Skeleton } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';

export default function Loading() {
  const t = useTranslations('Common');
  const loadingText = t('loading');

  return (
    <Layout>
      <main className="flex w-full flex-col" aria-busy="true" aria-live="polite" aria-label={loadingText}>
        <div className="border-b border-border bg-background">
          <ContentArea className="flex flex-col gap-4 pt-5 pb-6 sm:gap-5 sm:pt-6 sm:pb-7 md:pt-8 md:pb-8">
            <Breadcrumb
              aria-hidden="true"
              items={[
                { label: <Skeleton className="h-4 w-10 rounded-md" /> },
                { label: <Skeleton className="h-4 w-28 rounded-md" /> },
              ]}
            />

            <div
              data-testid="skel-product-hero"
              className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between md:gap-6"
            >
              <div className="flex w-full items-start gap-3.5 sm:gap-4 md:gap-5">
                <Skeleton className="h-20 w-20 shrink-0 rounded-2xl shadow-card ring-1 ring-black/5 sm:h-24 sm:w-24" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <Skeleton className="h-8 w-48 rounded-lg sm:h-9 sm:w-64" />
                  <Skeleton className="h-4 w-full max-w-md rounded" />
                  <div className="flex items-center gap-2 pt-1">
                    <Skeleton className="h-6 w-16 rounded-md" />
                    <Skeleton className="h-6 w-16 rounded-md" />
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Skeleton className="h-10 w-28 rounded-xl sm:h-11 sm:w-32" />
                <Skeleton className="h-10 w-20 rounded-xl sm:h-11 sm:w-24" />
                <Skeleton className="h-10 w-10 rounded-xl sm:h-11 sm:w-11" />
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Skeleton className="h-10 sm:h-11 w-36 sm:w-40 rounded-xl" />
            </div>
          </ContentArea>
        </div>

        <div className="relative border-y border-border bg-background/90 backdrop-blur-md">
          <ContentArea>
            <div className="flex gap-1 sm:gap-1.5 overflow-hidden px-1 py-2">
              <Skeleton className="h-11 sm:h-9 w-20 rounded-full" />
              <Skeleton className="h-11 sm:h-9 w-20 rounded-full" />
              <Skeleton className="h-11 sm:h-9 w-20 rounded-full" />
              <Skeleton className="h-11 sm:h-9 w-24 rounded-full" />
              <Skeleton className="h-11 sm:h-9 w-20 rounded-full" />
            </div>
          </ContentArea>
        </div>

        <ContentArea
          id="detail-content"
          className="flex flex-col gap-10 pt-6 pb-16 sm:gap-12 md:gap-14 md:pt-8 md:pb-24"
        >
          <SectionSkeleton testId="skel-product-feature" titleWidth="w-24" kind="features" />
          <SectionSkeleton testId="skel-product-alternatives" titleWidth="w-28" kind="alternatives" />
          <div data-testid="skel-product-desc" className="flex flex-col gap-4 md:gap-5">
            <Skeleton className="h-7 w-28 rounded-lg" />
            <div className="rounded-card-lg border border-border bg-background p-5 shadow-card sm:p-6 md:p-8">
              <div className="flex flex-col gap-3">
                <Skeleton className="h-4 w-full rounded" />
                <Skeleton className="h-4 w-11/12 rounded" />
                <Skeleton className="h-4 w-4/5 rounded" />
                <div className="my-3 flex flex-col gap-2 rounded-xl border border-border bg-muted p-4">
                  <Skeleton className="h-4 w-1/3 rounded" />
                  <Skeleton className="h-3.5 w-3/4 rounded" />
                </div>
                <Skeleton className="h-4 w-2/3 rounded" />
              </div>
            </div>
          </div>

          <SectionSkeleton testId="skel-product-image" titleWidth="w-24" kind="photos" />
          <SectionSkeleton testId="skel-product-company" titleWidth="w-24" kind="company" />
        </ContentArea>
      </main>
    </Layout>
  );
}

function SectionSkeleton({
  testId,
  titleWidth,
  kind,
}: {
  testId: string;
  titleWidth: string;
  kind: ComponentProps<typeof ProductSectionSkeleton>['kind'];
}) {
  return (
    <div data-testid={testId} className="flex flex-col gap-4 md:gap-5">
      <Skeleton className={`h-7 ${titleWidth} rounded-lg`} />
      <ProductSectionSkeleton kind={kind} />
    </div>
  );
}
