'use client';

import { EmptyState, Sparkles } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import { FeatureItem } from '../../uis';
import { ProductSectionContent } from '../ProductSectionContent';
import { useProductFeatureList } from './useProductFeatureList';

export const ProductFeatureList = bind(useProductFeatureList, ({ features, error, refetch }) => (
  <ProductSectionContent error={error} refetch={refetch}>
    <ProductFeatureListContent features={features} />
  </ProductSectionContent>
));

function ProductFeatureListContent({ features }: Pick<ReturnType<typeof useProductFeatureList>, 'features'>) {
  const t = useTranslations('ProductDetail.feature');

  if (features.length === 0) {
    return (
      <div
        data-testid="product-features-empty"
        className="rounded-card-lg border border-dashed border-border bg-muted/50"
      >
        <EmptyState size="sm" titleAs="p" icon={<Sparkles size={18} aria-hidden="true" />} title={t('empty')} />
      </div>
    );
  }

  return (
    <div role="list" aria-label={t('title')} className="flex flex-col gap-3.5 sm:gap-4">
      {features.map(feature => (
        <FeatureItem
          key={feature.id}
          name={feature.name}
          emoji={feature.emoji || undefined}
          description={feature.summary ?? undefined}
          screenshots={feature.screenshots.map(item => ({
            id: item.id,
            imageAlt: item.imageAlt,
            imageUrl: item.imageUrl,
          }))}
        />
      ))}
    </div>
  );
}
