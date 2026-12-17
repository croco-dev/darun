'use client';

import { EmptyState } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import { FeatureItem, featureListClassName } from '../../uis';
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
      <div data-testid="product-features-empty">
        <EmptyState size="inline" title={t('empty')} />
      </div>
    );
  }

  return (
    <div role="list" aria-label={t('title')} className={featureListClassName}>
      {features.map(feature => (
        <FeatureItem
          key={feature.id}
          name={feature.name}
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
