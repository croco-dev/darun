import { PageShell } from '@darun/ui-admin';
import { getProductSubpage } from '../../../../../features/products/productBasic';
import { ProductCompanyEditSection } from '../../../../../features/products/ProductCompanyEditSection';

type PageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  return { title: (await getProductSubpage(slug, '운영사 연결')).documentTitle };
}

export default async function ProductCompanyEditPage({ params }: PageProps) {
  const { slug } = await params;
  const page = await getProductSubpage(slug, '운영사 연결');
  return (
    <PageShell title={page.title} description={page.description} backHref={`/products/${slug}`}>
      <ProductCompanyEditSection slug={slug} />
    </PageShell>
  );
}
