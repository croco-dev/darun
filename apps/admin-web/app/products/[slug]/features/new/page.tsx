import { PageShell, AdminPanel, AdminSectionHeader, AdminSectionBody } from '@darun/ui-admin';
import { NewProductFeatureFormSection } from '../../../../../features/products/NewProductFeatureFormSection';
import { getProductSubpage } from '../../../../../features/products/productBasic';

type PageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  return { title: (await getProductSubpage(slug, '기능 추가')).documentTitle };
}

export default async function NewProductFeaturePage({ params }: PageProps) {
  const { slug } = await params;
  const page = await getProductSubpage(slug, '기능 추가');
  return (
    <PageShell title={page.title} description={page.description} backHref={`/products/${slug}`}>
      <AdminPanel>
        <AdminSectionHeader title="기능" />
        <AdminSectionBody>
          <NewProductFeatureFormSection productSlug={slug} />
        </AdminSectionBody>
      </AdminPanel>
    </PageShell>
  );
}
