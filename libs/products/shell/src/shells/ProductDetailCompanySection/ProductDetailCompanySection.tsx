'use client';

import { useTranslations } from 'next-intl';
import { Suspense } from 'react';
import { ProductCompany } from '../../components';
import { useProductCompany } from '../../components/ProductCompany/useProductCompany';
import { useReportMissingSection } from '../../components/ProductMissingSections';
import { ProductDetailSection, ProductSectionLoading } from '../../components/ProductSectionContent';

type ProductDetailCompanySectionProps = { slug: string };

export const ProductDetailCompanySection = ({ slug }: ProductDetailCompanySectionProps) => {
  const t = useTranslations('ProductDetail');

  return (
    <Suspense
      fallback={
        <ProductDetailSection id="company-info" title={t('company.title')}>
          <ProductSectionLoading kind="company" />
        </ProductDetailSection>
      }
    >
      <ProductCompanySectionContent slug={slug} />
    </Suspense>
  );
};

function ProductCompanySectionContent({ slug }: ProductDetailCompanySectionProps) {
  const t = useTranslations('ProductDetail');
  const result = useProductCompany({ slug });
  const { company } = result;
  const isMissing = !result.error && !(company?.name || company?.type || company?.address || company?.startAt);
  useReportMissingSection('company-info', isMissing);
  if (isMissing) return null;

  return (
    <ProductDetailSection id="company-info" title={t('company.title')} subtitle={t('company.description')}>
      <ProductCompany.ViewComponent {...result} />
    </ProductDetailSection>
  );
}
