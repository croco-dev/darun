'use client';

import { ProductDetailViewTracker } from '@darun/analytics-client';
import {
  CompareTray,
  ProductAlternativeSection,
  ProductDescriptionSection,
  ProductDetailCompanySection,
  ProductDetailFeatureSection,
  ProductPhotoSection,
  ProductSummary,
  ProductTocSection,
} from '@darun/products-shell';
import { Breadcrumb, ContentArea } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useLocale, useTranslations } from 'next-intl';
import { Fragment, type ReactNode } from 'react';

export const ProductDetailPage = ({
  params: { slug },
  productName,
  companionProducts,
  relatedMagazines,
}: {
  params: { slug: string; locale?: string };
  productName?: string;
  companionProducts?: ReactNode;
  relatedMagazines?: ReactNode;
}) => {
  const locale = useLocale();
  const common = useTranslations('Common');

  return (
    <Layout>
      {/* A new product remounts every section so no state carries over from the previous one. */}
      <Fragment key={slug}>
        <ProductDetailViewTracker productSlug={slug} />
        <main className="flex w-full flex-col">
          <div className="border-b border-border bg-background">
            <ContentArea className="flex flex-col gap-4 pt-5 pb-6 sm:gap-5 sm:pt-6 sm:pb-7 md:pt-8 md:pb-8">
              <Breadcrumb
                data-testid="breadcrumb-product-detail"
                locale={locale}
                items={[
                  { label: common('home'), href: `/${locale}` },
                  { label: productName ?? slug, ariaCurrent: 'page' },
                ]}
              />
              <ProductSummary slug={slug} />
            </ContentArea>
          </div>
          <ProductTocSection />
          <ContentArea
            id="detail-content"
            className="flex flex-col gap-10 pt-6 pb-16 sm:gap-12 md:gap-14 md:pt-8 md:pb-24"
          >
            <ProductDetailFeatureSection slug={slug} />
            <ProductAlternativeSection slug={slug} />
            {companionProducts}
            <ProductDescriptionSection slug={slug} />
            <ProductPhotoSection slug={slug} />
            {relatedMagazines}
            <ProductDetailCompanySection slug={slug} />
          </ContentArea>
          <CompareTray />
        </main>
      </Fragment>
    </Layout>
  );
};
