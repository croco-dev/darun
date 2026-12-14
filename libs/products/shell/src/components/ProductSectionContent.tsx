'use client';

import { Button, EmptyState, SectionHeader, Skeleton } from '@darun/ui';
import { useTranslations } from 'next-intl';
import { useTransition, type ReactNode } from 'react';

export function ProductSectionContent({
  error,
  refetch,
  children,
}: {
  error?: Error;
  refetch: () => Promise<unknown>;
  children: ReactNode;
}) {
  const t = useTranslations('ProductDetail.sectionStatus');
  const [retrying, startRetry] = useTransition();
  if (!error) return children;

  return (
    <EmptyState
      tone="error"
      title={t('error')}
      action={
        <Button
          type="button"
          variant="shadow"
          color="secondary"
          size="sm"
          className="min-h-11 sm:min-h-0"
          disabled={retrying}
          aria-busy={retrying}
          onClick={event => {
            // Keep keyboard focus inside the section while the retry button is disabled and after it is replaced.
            // The nearest section wins over the page-wide #main-content, which is also tabindex=-1.
            const section = event.currentTarget.closest<HTMLElement>('section, [tabindex="-1"]');
            if (section && !section.hasAttribute('tabindex')) section.tabIndex = -1;
            section?.focus({ preventScroll: true });
            // A transition keeps the section mounted instead of swapping it for the suspense fallback.
            // Apollo exposes a failed retry through the same query's error state.
            startRetry(() => {
              void refetch().catch(() => {});
            });
          }}
        >
          {t('retry')}
        </Button>
      }
    />
  );
}

export type ProductSectionId = 'description' | 'screenshot' | 'features' | 'alternatives' | 'company-info';

export function ProductDetailSection({
  id,
  title,
  subtitle,
  children,
}: {
  id: ProductSectionId;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section
      className="flex flex-col gap-4 scroll-mt-[var(--product-section-offset,8rem)] md:gap-5"
      id={id}
      tabIndex={-1}
    >
      <SectionHeader title={title} subtitle={subtitle} />
      {children}
    </section>
  );
}

const cardClassName = 'rounded-card-lg border border-border bg-background shadow-card';

const skeletons = {
  links: () => (
    <div className="flex items-center gap-2.5">
      <Skeleton className="h-10 w-36 rounded-xl sm:h-11 sm:w-40" />
    </div>
  ),
  photos: () => (
    <div className={`${cardClassName} overflow-hidden p-4 sm:p-5 md:p-6`}>
      <div className="flex gap-3.5 overflow-hidden">
        <Skeleton className="h-56 w-80 shrink-0 rounded-xl sm:h-64 sm:w-96" />
        <Skeleton className="h-56 w-80 shrink-0 rounded-xl sm:h-64 sm:w-96" />
      </div>
    </div>
  ),
  // Mirrors FeatureItem: a flat bordered card with an emoji glyph, the name and one summary line.
  features: () => (
    <div className="flex flex-col gap-3.5 sm:gap-4">
      {['w-36', 'w-40'].map(width => (
        <div key={width} className="rounded-card border border-border bg-background p-5 sm:p-6">
          <div className="flex items-start gap-3.5">
            <Skeleton className="mt-0.5 h-5 w-5 shrink-0 rounded-md" />
            <div className="flex flex-1 flex-col gap-2 pt-0.5">
              <Skeleton className={`h-5 ${width} rounded`} />
              <Skeleton className="h-4 w-3/4 rounded" />
            </div>
          </div>
        </div>
      ))}
    </div>
  ),
  // Mirrors the alternative card (logo, name, summary, one tag, compare link) and the link to every alternative below.
  alternatives: () => (
    <div className="flex flex-col gap-3 md:gap-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
        {['w-28', 'w-32'].map(width => (
          <div key={width} className={`${cardClassName} flex flex-col gap-3.5 p-4 sm:p-5`}>
            <div className="flex items-start gap-3">
              <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className={`h-5 ${width} rounded`} />
                <Skeleton className="h-4 w-44 max-w-full rounded" />
                <Skeleton className="h-5 w-12 rounded-md" />
              </div>
            </div>
            <Skeleton className="h-10 w-36 rounded-xl sm:h-11" />
          </div>
        ))}
      </div>
      <div className="flex justify-center pt-2">
        <Skeleton className="h-10 w-44 rounded-xl sm:h-11" />
      </div>
    </div>
  ),
  company: () => (
    <div className={`${cardClassName} p-5 sm:p-6 md:p-8`}>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-3 w-14 rounded" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
          <Skeleton className="h-12 rounded-xl" />
          <Skeleton className="h-12 rounded-xl" />
        </div>
      </div>
    </div>
  ),
} as const;

export type ProductSectionSkeletonKind = keyof typeof skeletons;

export function ProductSectionSkeleton({ kind }: { kind: ProductSectionSkeletonKind }) {
  return <div aria-hidden="true">{skeletons[kind]()}</div>;
}

// The skeleton matches the route loading block so the section does not change shape while it loads.
export function ProductSectionLoading({ kind }: { kind: ProductSectionSkeletonKind }) {
  const t = useTranslations('ProductDetail.sectionStatus');
  return (
    <div role="status">
      <span className="sr-only">{t('loading')}</span>
      <ProductSectionSkeleton kind={kind} />
    </div>
  );
}

// Keep errored partial responses (including productBySlug: null) out of the cache used by the rest of the page.
export const productSectionQueryOptions = { errorPolicy: 'all', fetchPolicy: 'no-cache' } as const;
