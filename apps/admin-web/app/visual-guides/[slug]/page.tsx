import { PageShell } from '@darun/ui-admin';
import { getVisualGuideTitle } from '../../../features/detailPageNames';
import { VisualGuideEditor } from '../../../features/visual-guides/VisualGuideEditor';

export const metadata = { title: '화면 자료집 수정 | 다른 관리자' };

export default async function EditVisualGuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const title = await getVisualGuideTitle(slug);
  return (
    <PageShell
      title={title ?? '화면 자료집 수정'}
      description={title ? '화면 자료집 수정' : undefined}
      backHref="/visual-guides"
    >
      <VisualGuideEditor slug={slug} />
    </PageShell>
  );
}
