import { PageShell } from '@darun/ui-admin';
import { getVisualGuideTitle } from '../../../features/detailPageNames';
import { VisualGuideEditor } from '../../../features/visual-guides/VisualGuideEditor';

export default async function EditVisualGuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const title = await getVisualGuideTitle(slug);
  return (
    <PageShell
      title={title ?? '화면 자료집 편집'}
      description={title ? '화면 자료집 편집' : undefined}
      backHref="/visual-guides"
    >
      <VisualGuideEditor slug={slug} />
    </PageShell>
  );
}
