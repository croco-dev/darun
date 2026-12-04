import { PageShell, AdminPanel, AdminSectionHeader, AdminSectionBody } from '@darun/ui-admin';
import { NewProductLinkSection } from '../../../../../features/products/NewProductLinkSection';
import { getProductSubpage } from '../../../../../features/products/productBasic';

type PageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  return { title: (await getProductSubpage(slug, '링크 추가')).documentTitle };
}

export default async function NewProductLinkPage({ params }: PageProps) {
  const { slug } = await params;
  const page = await getProductSubpage(slug, '링크 추가');
  return (
    <PageShell title={page.title} description={page.description} backHref={`/products/${slug}`}>
      <AdminPanel>
        <AdminSectionHeader title="링크" />
        <AdminSectionBody>
          <NewProductLinkSection productSlug={slug} />
        </AdminSectionBody>
      </AdminPanel>
    </PageShell>
  );
}
