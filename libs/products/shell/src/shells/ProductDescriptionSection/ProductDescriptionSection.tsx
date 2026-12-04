'use client';

import { useTranslations } from 'next-intl';
import { ProductDescription } from '../../components';
import { useProductDescription } from '../../components/ProductDescription/useProductDescription';
import { useReportMissingSection } from '../../components/ProductMissingSections';
import { ProductDetailSection } from '../../components/ProductSectionContent';

type ProductDescriptionSectionProps = {
  slug: string;
};

export const ProductDescriptionSection = ({ slug }: ProductDescriptionSectionProps) => {
  const t = useTranslations('ProductDetail');
  const result = useProductDescription({ slug });
  const isMissing = !result.description;
  useReportMissingSection('description', isMissing);
  if (isMissing) return null;

  return (
    <ProductDetailSection id="description" title={t('description.title')}>
      <ProductDescription.ViewComponent {...result} />
    </ProductDetailSection>
  );
};
