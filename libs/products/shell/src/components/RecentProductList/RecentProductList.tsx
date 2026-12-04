'use client';

import { EmptyState, Sparkles } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import { ProductCard } from '../ProductCard';
import { ProductSectionContent } from '../ProductSectionContent';
import { useRecentProductList } from './useRecentProductList';

export const RecentProductList = bind(useRecentProductList, ({ products, locale, error, refetch }) => (
  <ProductSectionContent error={error} refetch={refetch}>
    <RecentProductListContent products={products} locale={locale} />
  </ProductSectionContent>
));

function RecentProductListContent({
  products,
  locale,
}: Pick<ReturnType<typeof useRecentProductList>, 'products' | 'locale'>) {
  const t = useTranslations('home');

  if (products.length === 0) {
    return (
      <div className="rounded-card-lg border border-dashed border-border bg-muted/50">
        <EmptyState size="sm" titleAs="p" icon={<Sparkles size={18} aria-hidden="true" />} title={t('recent.empty')} />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 lg:gap-5">
      {products.map(product => (
        <ProductCard
          key={product.id}
          product={product}
          href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=recent`}
          source="recent"
        />
      ))}
    </div>
  );
}
