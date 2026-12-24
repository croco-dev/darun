import { Button, LogoImage } from '@darun/ui';
import { PageShell } from '@darun/ui-admin';
import { Link, notFound } from '@darun/utils-router';
import type { ReactNode } from 'react';
import {
  ProductDetailAlternativeSection,
  ProductDetailCategorySection,
  ProductDetailCompanySection,
  ProductDetailDescriptionSection,
  ProductDetailFeatureSection,
  ProductDetailHeaderActions,
  ProductDetailLinkSection,
  ProductDetailPublishPrompt,
  ProductDetailScreenshotSection,
  ProductDetailFlowSection,
  ProductDetailStatus,
  ProductDetailPreviousNamesSection,
} from '../../../features/products';
import { getProductBasic } from '../../../features/products/productBasic';
import { ProductDetailCompanionSection } from '../../../features/products/ProductDetailCompanionSection';
import { ProductFeatureResearchPanel } from '../../../features/products/ProductDetailFeatureSection/ProductFeatureResearchPanel';
import { DetailRailSection } from '../../../features/products/ProductDetailLayout';
import { ProductDetailSectionNav } from '../../../features/products/ProductDetailSectionNav';
import { ProductDetailTagsSection } from '../../../features/products/ProductDetailTagsSection';

type PageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  const name = (await getProductBasic(slug))?.name.trim();
  return {
    title: name ? `${name} | 다른 관리자` : '서비스 상세 | 다른 관리자',
  };
}

export default async function ProductDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const product = await getProductBasic(slug);
  if (product === null) notFound();
  const productName = product?.name.trim() || null;
  const summary = product?.summary?.trim();
  return (
    <PageShell
      title={productName ?? '서비스 상세'}
      description={[summary || (productName ? '한 줄 소개가 없습니다.' : null), slug].filter(Boolean).join(' · ')}
      leading={
        productName ? (
          <LogoImage
            src={product?.logoUrl}
            fallbackSrc="/images/default-product-icon.svg"
            fallbackLabel={productName}
            alt={`${productName} 서비스 로고`}
            width={48}
            height={48}
            className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-border bg-background object-contain"
          />
        ) : undefined
      }
      rightSide={
        <div className="flex max-w-[calc(100vw-2.5rem)] flex-wrap items-center gap-2 sm:max-w-none">
          <ProductDetailHeaderActions slug={slug} />
          {product && (
            <Button
              as={Link}
              href={`/products/${encodeURIComponent(product.slug)}/work-examples`}
              variant="contained"
              color="secondary"
              size="sm"
            >
              작업 예시 관리
            </Button>
          )}
        </div>
      }
      backHref="/products"
    >
      <ProductDetailPublishPrompt slug={slug} />
      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 rounded-card border border-border bg-background shadow-card">
          <ProductDetailSectionNav className="sticky top-0 z-10 rounded-t-card border-b border-border bg-background/95 px-3 backdrop-blur-sm" />
          <div className="divide-y divide-border">
            <Anchor id="product-edit-description">
              <ProductDetailDescriptionSection slug={slug} />
            </Anchor>
            <Anchor id="product-edit-features">
              <ProductDetailFeatureSection slug={slug} />
              <ProductFeatureResearchPanel key={slug} slug={slug} />
            </Anchor>
            <Anchor id="product-edit-screenshots">
              <ProductDetailScreenshotSection slug={slug} />
            </Anchor>
            <Anchor id="product-edit-flows">
              <ProductDetailFlowSection slug={slug} />
            </Anchor>
            <Anchor id="product-edit-links">
              <ProductDetailLinkSection slug={slug} />
            </Anchor>
            <Anchor id="product-edit-alternatives">
              <ProductDetailAlternativeSection slug={slug} />
            </Anchor>
            <Anchor id="product-edit-companions">
              <ProductDetailCompanionSection slug={slug} />
            </Anchor>
          </div>
        </div>
        <aside
          aria-label="서비스 상태와 분류"
          className="min-w-0 divide-y divide-border self-start rounded-card border border-border bg-background shadow-card"
        >
          <DetailRailSection title="상태">
            <ProductDetailStatus slug={slug} />
          </DetailRailSection>
          <Anchor id="product-edit-category">
            <ProductDetailCategorySection key={slug} slug={slug} />
          </Anchor>
          <Anchor id="product-edit-tags">
            <ProductDetailTagsSection slug={slug} />
          </Anchor>
          <Anchor id="product-edit-previous-names">
            <ProductDetailPreviousNamesSection slug={slug} />
          </Anchor>
          <Anchor id="product-edit-company">
            <ProductDetailCompanySection slug={slug} />
          </Anchor>
        </aside>
      </div>
    </PageShell>
  );
}

function Anchor({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div id={id} tabIndex={-1} className="scroll-mt-14 focus:outline-none">
      {children}
    </div>
  );
}
