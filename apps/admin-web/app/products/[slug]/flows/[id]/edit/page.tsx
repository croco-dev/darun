import { AdminPanel, AdminSectionBody, PageShell } from '@darun/ui-admin';
import { getProductSubpage } from '../../../../../../features/products/productBasic';
import { EditProductFlowPanel } from '../../../../../../features/products/ProductFlowEditor/EditProductFlowPanel';

type PageProps = {
  params: Promise<{
    slug: string;
    id: string;
  }>;
};

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  return { title: (await getProductSubpage(slug, 'UX 플로 수정')).documentTitle };
}

export default async function EditProductFlowPage({ params }: PageProps) {
  const { slug, id } = await params;
  const page = await getProductSubpage(slug, 'UX 플로 수정');
  return (
    <PageShell title={page.title} description={page.description} backHref={`/products/${slug}`}>
      <AdminPanel className="max-w-4xl">
        <AdminSectionBody>
          <EditProductFlowPanel slug={slug} flowId={id} />
        </AdminSectionBody>
      </AdminPanel>
    </PageShell>
  );
}
