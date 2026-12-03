import { PageShell } from '@darun/ui-admin';
import { VisualGuideEditor } from '../../../features/visual-guides/VisualGuideEditor';

export default async function EditVisualGuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <PageShell title="화면 자료집 편집" backHref="/visual-guides">
      <VisualGuideEditor slug={slug} />
    </PageShell>
  );
}
