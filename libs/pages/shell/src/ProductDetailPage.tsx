'use client';

import { ProductDetailViewTracker } from '@darun/analytics-client';
import {
  CompareTray,
  ProductAlternativeSection,
  ProductDescriptionSection,
  ProductDetailCompanySection,
  ProductDetailFeatureSection,
  ProductMissingSectionsNotice,
  ProductMissingSectionsProvider,
  ProductPhotoSection,
  ProductSummary,
  ProductSummaryLink,
  ProductTocSection,
} from '@darun/products-shell';
import { Breadcrumb, ContentArea } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useLocale } from 'next-intl';
import type { ReactNode } from 'react';

export const ProductDetailPage = ({
  params: { slug },
  productName,
  relatedMagazines,
}: {
  params: { slug: string; locale?: string };
  productName?: string;
  relatedMagazines?: ReactNode;
}) => {
  const locale = useLocale();
  const isKo = locale === 'ko';

  return (
    <Layout>
      <ProductMissingSectionsProvider key={slug}>
        <ProductDetailViewTracker productSlug={slug} />
        <main className="flex w-full flex-col">
          <div className="relative overflow-hidden border-b border-dark-150/60 bg-gradient-to-b from-white via-surface-50 to-surface-100/40">
            <ContentArea className="relative z-10 flex flex-col gap-4 pt-5 pb-6 sm:gap-5 sm:pt-6 sm:pb-7 md:pt-8 md:pb-8">
              <Breadcrumb
                touchTarget
                data-testid="breadcrumb-product-detail"
                ariaLabel={isKo ? '탐색 경로' : 'Breadcrumb'}
                items={[
                  { label: isKo ? '홈' : 'Home', href: `/${locale}` },
                  { label: productName ?? slug, ariaCurrent: 'page' },
                ]}
              />
              <ProductSummary slug={slug} />
              <ProductSummaryLink slug={slug} />
            </ContentArea>
          </div>
          <ProductTocSection />
          <ContentArea
            id="detail-content"
            className="flex flex-col gap-10 pt-6 pb-16 sm:gap-12 md:gap-14 md:pt-8 md:pb-24"
          >
            <ProductDescriptionSection slug={slug} />
            <ProductPhotoSection slug={slug} />
            <ProductDetailFeatureSection slug={slug} />
            <ProductAlternativeSection slug={slug} />
            {relatedMagazines}
            <ProductDetailCompanySection slug={slug} />
            <ProductMissingSectionsNotice />
          </ContentArea>
          <CompareTray />
        </main>
      </ProductMissingSectionsProvider>
    </Layout>
  );
};
