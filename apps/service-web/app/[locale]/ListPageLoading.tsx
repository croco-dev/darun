'use client';

import { Breadcrumb, cn, ContentArea, Skeleton } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

// List screens open with a breadcrumb and a small page heading (PageHeading size="sm") inside ContentArea py-8 sm:py-12;
// each route's loading screen keeps that frame so only the list below fills in when the data arrives.
export function ListPageLoading({
  testId,
  className,
  heading,
  children,
}: {
  testId: string;
  className?: string;
  heading?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations('Common');
  return (
    <Layout>
      <main
        data-testid={testId}
        className="flex w-full flex-col"
        aria-busy="true"
        aria-live="polite"
        aria-label={t('loading')}
      >
        <ContentArea className={cn('flex flex-col gap-6 py-8 sm:py-12', className)}>
          <Breadcrumb
            aria-hidden="true"
            items={[
              { label: <Skeleton className="h-4 w-8 rounded-md" /> },
              { label: <Skeleton className="h-4 w-24 rounded-md" /> },
            ]}
          />
          {heading ?? <Skeleton className="h-8 w-48 rounded-lg sm:h-9 sm:w-60" />}
          {children}
        </ContentArea>
      </main>
    </Layout>
  );
}
