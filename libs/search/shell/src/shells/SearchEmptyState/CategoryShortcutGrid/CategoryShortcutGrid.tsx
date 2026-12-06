'use client';

import { useSuspenseQuery } from '@apollo/client/react';
import { ProductSectionContent } from '@darun/products-shell';
import { CompactCategoriesForSearchProductListDocument } from '@darun/provider-graphql';
import { Compass, EmptyState } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense, useId, type ReactNode } from 'react';

export function CategoryShortcutGrid({ fallback }: { fallback: ReactNode }) {
  const requestId = useId();
  return (
    <Suspense fallback={fallback}>
      <CategoryShortcuts requestId={requestId} />
    </Suspense>
  );
}

function CategoryShortcuts({ requestId }: { requestId: string }) {
  const locale = useLocale();
  const t = useTranslations('Search.page');
  const { data, error, refetch } = useSuspenseQuery(CompactCategoriesForSearchProductListDocument, {
    queryKey: requestId,
    errorPolicy: 'all',
    variables: { first: 8, locale },
  });

  const categories = data?.categories ?? [];

  return (
    <div data-testid="category-shortcut-grid">
      <ProductSectionContent error={error} refetch={refetch}>
        {categories.length === 0 ? (
          <div className="rounded-card-lg border border-dashed border-border bg-muted/50">
            <EmptyState
              size="sm"
              titleAs="p"
              icon={<Compass size={18} aria-hidden="true" />}
              title={t('categoriesEmpty')}
            />
          </div>
        ) : (
          <div
            className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:gap-3"
            role="group"
            aria-label={locale === 'ko' ? '카테고리별 둘러보기' : 'Browse by category'}
          >
            {categories.map(cat => (
              <Link
                key={cat.id}
                href={`/${locale}/categories/${encodeURIComponent(cat.slug)}`}
                className="flex min-h-11 items-center rounded-xl border border-border bg-background px-4 text-left text-sm font-medium text-foreground transition-colors duration-150 hover:border-border-strong hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2"
              >
                <span className="truncate min-w-0 flex-1">{locale === 'ko' ? cat.labelKo : cat.labelEn}</span>
              </Link>
            ))}
          </div>
        )}
      </ProductSectionContent>
    </div>
  );
}
