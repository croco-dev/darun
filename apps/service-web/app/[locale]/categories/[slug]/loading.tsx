'use client';

import { ProductCardSkeleton } from '@darun/products-shell';
import { ChevronRight, SectionWrapper, Skeleton } from '@darun/ui';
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
        <SectionWrapper background="transparent" spacing="md">
          <div className="flex flex-col gap-6 md:gap-8">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <Skeleton className="h-4 w-8 rounded-md" />
              <ChevronRight size={12} className="shrink-0 text-dark-400 stroke-[2.25] select-none" />
              <Skeleton className="h-4 w-20 rounded-md" />
            </div>

            <div className="flex items-start gap-4 sm:gap-5">
              <Skeleton className="h-12 w-12 shrink-0 rounded-2xl sm:h-14 sm:w-14" />
              <div className="flex flex-1 flex-col gap-2">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="h-8 w-44 rounded-lg sm:h-9 sm:w-56" />
                  <Skeleton className="h-6 w-16 rounded-lg" />
                </div>
                <Skeleton className="h-4 w-72 rounded max-w-md" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 lg:gap-5">
              {Array.from({ length: 8 }).map((_, i) => (
                <ProductCardSkeleton key={String(i)} />
              ))}
            </div>
          </div>
        </SectionWrapper>
      </main>
    </Layout>
  );
}
