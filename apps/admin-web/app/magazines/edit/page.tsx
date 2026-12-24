import { PageShell } from '@darun/ui-admin';
import { notFound } from '@darun/utils-router';
import { getMagazineTitle } from '../../../features/detailPageNames';
import { MagazineEditSection } from '../../../features/magazines/MagazineEditSection/MagazineEditSection';

export const metadata = { title: '매거진 수정 | 다른 관리자' };

export default async function MagazineEditPage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string | string[] }>;
}) {
  const { slug } = await searchParams;
  if (typeof slug !== 'string' || !slug) notFound();
  const title = await getMagazineTitle(slug);
  return (
    <PageShell title={title ?? '매거진 수정'} description={title ? '매거진 수정' : undefined} backHref="/magazines">
      <MagazineEditSection key={slug} slug={slug} />
    </PageShell>
  );
}
