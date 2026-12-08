import { PageShell } from '@darun/ui-admin';
import { notFound } from '@darun/utils-router';
import { getMagazineTitle } from '../../../features/detailPageNames';
import { MagazineEditSection } from '../../../features/magazines/MagazineEditSection/MagazineEditSection';

export default async function MagazineEditPage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string | string[] }>;
}) {
  const { slug } = await searchParams;
  if (typeof slug !== 'string' || !slug) notFound();
  const title = await getMagazineTitle(slug);
  return (
    <PageShell title={title || '매거진 편집'} description={title ? '매거진 편집' : undefined} backHref="/magazines">
      <MagazineEditSection key={slug} slug={slug} />
    </PageShell>
  );
}
