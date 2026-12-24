'use client';

import { AlternativeCardsSkeleton } from '@darun/products-shell';
import { Breadcrumb, ContentArea, Skeleton, pageFrameClassName } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useTranslations } from 'next-intl';

export default function Loading() {
  const t = useTranslations('Common');

  return (
    <Layout>
      <main className="flex w-full flex-col" aria-busy="true" aria-live="polite" aria-label={t('loading')}>
        <ContentArea className={pageFrameClassName}>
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
            <AlternativeCardsSkeleton />
          </div>
        </ContentArea>
      </main>
    </Layout>
  );
}
