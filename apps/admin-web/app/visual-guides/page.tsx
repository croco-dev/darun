import { Button } from '@darun/ui';
import { PageShell } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { Suspense } from 'react';
import { VisualGuideIndex } from '../../features/visual-guides/VisualGuideIndex';

export default function AdminVisualGuidesPage() {
  return (
    <PageShell
      title="화면 자료집"
      rightSide={
        <Button as={Link} href="/visual-guides/new" variant="contained">
          새 자료집
        </Button>
      }
    >
      <Suspense>
        <VisualGuideIndex />
      </Suspense>
    </PageShell>
  );
}
