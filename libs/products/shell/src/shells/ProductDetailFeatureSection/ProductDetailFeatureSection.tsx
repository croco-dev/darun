'use client';

import { useTranslations } from 'next-intl';
import { Suspense } from 'react';
import { ProductFeatureList } from '../../components';
import { useProductFeatureList } from '../../components/ProductFeatureList/useProductFeatureList';
import { useReportMissingSection } from '../../components/ProductMissingSections';
import { ProductDetailSection, ProductSectionLoading } from '../../components/ProductSectionContent';

type ProductDetailFeatureSectionProps = {
  slug: string;
};

export const ProductDetailFeatureSection = ({ slug }: ProductDetailFeatureSectionProps) => {
  const t = useTranslations('ProductDetail');

  return (
    <Suspense
      fallback={
        <ProductDetailSection id="features" title={t('feature.title')}>
          <ProductSectionLoading kind="features" />
        </ProductDetailSection>
      }
    >
      <ProductFeatureSectionContent slug={slug} />
    </Suspense>
  );
};

function ProductFeatureSectionContent({ slug }: ProductDetailFeatureSectionProps) {
  const t = useTranslations('ProductDetail');
  const features = useProductFeatureList({ slug });
  const isMissing = !features.error && features.features.length === 0;
  useReportMissingSection('features', isMissing);
  if (isMissing) return null;

  return (
    <ProductDetailSection id="features" title={t('feature.title')}>
      <ProductFeatureList.ViewComponent {...features} />
    </ProductDetailSection>
  );
}
