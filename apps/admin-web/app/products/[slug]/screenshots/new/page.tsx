import { PageShell, AdminPanel, AdminSectionHeader, AdminSectionBody } from '@darun/ui-admin';
import { NewProductScreenshotFormSection } from '../../../../../features/products/NewProductScreenshotFormSection';
import { getProductSubpage } from '../../../../../features/products/productBasic';

type PageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  return { title: (await getProductSubpage(slug, '스크린샷 추가')).documentTitle };
}

export default async function NewProductScreenshotPage({ params }: PageProps) {
  const { slug } = await params;
  const page = await getProductSubpage(slug, '스크린샷 추가');
  return (
    <PageShell title={page.title} description={page.description} backHref={`/products/${slug}`}>
      <AdminPanel>
        <AdminSectionHeader title="스크린샷" />
        <AdminSectionBody>
          <NewProductScreenshotFormSection productSlug={slug} />
        </AdminSectionBody>
      </AdminPanel>
    </PageShell>
  );
}
