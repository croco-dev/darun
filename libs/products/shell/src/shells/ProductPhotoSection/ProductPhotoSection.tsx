'use client';

import { useTranslations } from 'next-intl';
import { Suspense } from 'react';
import { ProductPhotos } from '../../components';
import { useReportMissingSection } from '../../components/ProductMissingSections';
import { useProductPhotos } from '../../components/ProductPhotos/useProductPhotos';
import { ProductDetailSection, ProductSectionLoading } from '../../components/ProductSectionContent';

type ProductPhotoSectionProps = { slug: string };

export const ProductPhotoSection = ({ slug }: ProductPhotoSectionProps) => {
  const t = useTranslations('ProductDetail');

  return (
    <Suspense
      fallback={
        <ProductDetailSection id="screenshot" title={t('photo.title')}>
          <ProductSectionLoading kind="photos" />
        </ProductDetailSection>
      }
    >
      <ProductPhotoSectionContent slug={slug} />
    </Suspense>
  );
};

function ProductPhotoSectionContent({ slug }: ProductPhotoSectionProps) {
  const t = useTranslations('ProductDetail');
  const photos = useProductPhotos({ slug });
  const isMissing = !photos.error && photos.photos.length === 0;
  useReportMissingSection('screenshot', isMissing);
  if (isMissing) return null;

  return (
    <ProductDetailSection id="screenshot" title={t('photo.title')}>
      <ProductPhotos.ViewComponent {...photos} />
    </ProductDetailSection>
  );
}
