import { AdminPanel, AdminSectionBody, AdminSectionHeader, PageShell } from '@darun/ui-admin';
import { getProductSubpage } from '../../../../../features/products/productBasic';
import { NewProductFlowPanel } from '../../../../../features/products/ProductFlowEditor/NewProductFlowPanel';

type PageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  return { title: (await getProductSubpage(slug, 'UX 플로 추가')).documentTitle };
}

export default async function NewProductFlowPage({ params }: PageProps) {
  const { slug } = await params;
  const page = await getProductSubpage(slug, 'UX 플로 추가');
  return (
    <PageShell title={page.title} description={page.description} backHref={`/products/${slug}`}>
      <AdminPanel>
        <AdminSectionHeader title="새 플로" />
        <AdminSectionBody>
          <NewProductFlowPanel slug={slug} />
        </AdminSectionBody>
      </AdminPanel>
    </PageShell>
  );
}
