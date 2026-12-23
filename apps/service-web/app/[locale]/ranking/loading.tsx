'use client';

import { ProductRowListSkeleton } from '@darun/products-shell';
import { Breadcrumb, SectionWrapper, Skeleton, pageFrameClassName } from '@darun/ui';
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
        <SectionWrapper background="transparent" spacing="none" className={pageFrameClassName}>
          <div className="flex flex-col gap-5 sm:gap-6 md:gap-8">
            <Breadcrumb
              aria-hidden="true"
              items={[
                { label: <Skeleton className="h-4 w-8 rounded-md" /> },
                { label: <Skeleton className="h-4 w-16 rounded-md" /> },
              ]}
            />
            <div className="flex flex-col gap-4">
              <Skeleton className="h-8 w-40 rounded-lg sm:h-9 sm:w-48" />
              <Skeleton className="h-12 w-44 rounded-full" />
              <Skeleton className="h-4 w-72 rounded max-w-md" />
            </div>
            <ProductRowListSkeleton rows={8} ranked trailing={false} />
          </div>
        </SectionWrapper>
      </main>
    </Layout>
  );
}
