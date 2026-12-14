import { AdminErrorState, AdminPanel, PageShell } from '@darun/ui-admin';
import { getProductBasic } from '../../../../features/products/productBasic';
import { ProductWorkExamples } from '../../../../features/products/ProductWorkExamples';

type PageProps = {
  params: Promise<{ slug: string }>;
};

const title = '작업 예시 관리';

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  const name = (await getProductBasic(slug))?.name.trim();
  return { title: `${title}${name ? ` · ${name}` : ''} | 다른 관리자` };
}

export default async function ProductWorkExamplesPage({ params }: PageProps) {
  const { slug } = await params;
  const product = await getProductBasic(slug);
  const productSlug = product?.slug ?? slug;

  return (
    <PageShell
      title={title}
      description={[product?.name.trim(), productSlug].filter(Boolean).join(' · ')}
      backHref={`/products/${encodeURIComponent(productSlug)}`}
    >
      {product ? (
        <ProductWorkExamples key={product.id} productId={product.id} />
      ) : (
        <AdminPanel className="max-w-2xl">
          <AdminErrorState title="서비스를 확인하지 못했습니다." description="서비스 상세에서 다시 열어 주세요." />
        </AdminPanel>
      )}
    </PageShell>
  );
}
