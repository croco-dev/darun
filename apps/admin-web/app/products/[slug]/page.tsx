import { ProductContentReviewPanel, ProductTagsForm } from '@darun/products-feature';
import { PageShell, AdminPanel, AdminSectionHeader, AdminSectionBody } from '@darun/ui-admin';
import type { ReactNode } from 'react';
import {
  ProductDetailAlternativeSection,
  ProductDetailCategorySection,
  ProductDetailCompanySection,
  ProductDetailDescriptionSection,
  ProductDetailFeatureSection,
  ProductDetailInfoSection,
  ProductDetailLinkSection,
  ProductDetailScreenshotSection,
  ProductDetailFlowSection,
} from '../../../features/products';
import { getProductBasic } from '../../../features/products/productBasic';
import { ProductFeatureResearchPanel } from '../../../features/products/ProductDetailFeatureSection/ProductFeatureResearchPanel';
import { ProductDetailSectionNav } from '../../../features/products/ProductDetailSectionNav';

type PageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  const product = await getProductBasic(slug);
  return {
    title: product?.name ? `${product.name} | 다른 관리자` : '서비스 상세 | 다른 관리자',
  };
}

export default async function ProductDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const product = await getProductBasic(slug);
  const productName = product?.name.trim() || null;
  return (
    <PageShell
      title={productName ?? '서비스 상세'}
      description={productName ? '서비스 상세' : undefined}
      backHref="/products"
    >
      <ProductDetailInfoSection slug={slug} />
      <div className="mt-6 flex flex-col gap-6 xl:grid xl:grid-cols-[minmax(0,1fr)_10rem]">
        <ProductDetailSectionNav className="sticky top-0 z-10 -mx-5 border-b border-border bg-muted/95 px-5 py-1.5 backdrop-blur-sm xl:top-5 xl:col-start-2 xl:row-start-1 xl:mx-0 xl:self-start xl:border-0 xl:bg-transparent xl:p-0 xl:backdrop-blur-none" />
        <div className="flex min-w-0 flex-col gap-10 xl:col-start-1 xl:row-start-1">
          <SectionGroup label="콘텐츠">
            <Anchor id="product-content-review">
              <ProductContentReviewPanel slug={slug} />
            </Anchor>
            <Anchor id="product-edit-description">
              <ProductDetailDescriptionSection slug={slug} />
            </Anchor>
            <Anchor id="product-edit-features">
              <ProductDetailFeatureSection slug={slug} />
            </Anchor>
            <Anchor id="product-edit-feature-research">
              <ProductFeatureResearchPanel key={slug} slug={slug} />
            </Anchor>
          </SectionGroup>
          <SectionGroup label="분류">
            <Anchor id="product-edit-category">
              <ProductDetailCategorySection key={slug} slug={slug} />
            </Anchor>
            <Anchor id="product-edit-tags">
              <AdminPanel>
                <AdminSectionHeader title="태그" />
                <AdminSectionBody>
                  <ProductTagsForm slug={slug} />
                </AdminSectionBody>
              </AdminPanel>
            </Anchor>
            <Anchor id="product-edit-company">
              <ProductDetailCompanySection slug={slug} />
            </Anchor>
          </SectionGroup>
          <SectionGroup label="미디어">
            <Anchor id="product-edit-screenshots">
              <ProductDetailScreenshotSection slug={slug} />
            </Anchor>
            <Anchor id="product-edit-flows">
              <ProductDetailFlowSection slug={slug} />
            </Anchor>
          </SectionGroup>
          <SectionGroup label="연결">
            <Anchor id="product-edit-links">
              <ProductDetailLinkSection slug={slug} />
            </Anchor>
            <Anchor id="product-edit-alternatives">
              <ProductDetailAlternativeSection slug={slug} />
            </Anchor>
          </SectionGroup>
        </div>
      </div>
    </PageShell>
  );
}

function SectionGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <p className="border-b border-border pb-2 text-sm font-semibold text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

function Anchor({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div id={id} tabIndex={-1} className="scroll-mt-16 focus:outline-none xl:scroll-mt-5">
      {children}
    </div>
  );
}
