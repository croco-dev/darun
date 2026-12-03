import { PageShell } from '@darun/ui-admin';
import { VisualGuideEditor } from '../../../features/visual-guides/VisualGuideEditor';

export default function NewVisualGuidePage() {
  return (
    <PageShell title="새 화면 자료집" backHref="/visual-guides">
      <VisualGuideEditor />
    </PageShell>
  );
}
