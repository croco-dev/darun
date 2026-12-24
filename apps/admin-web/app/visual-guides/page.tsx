import { Button, Plus } from '@darun/ui';
import { AdminLoadingState, PageShell } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { Suspense } from 'react';
import { VisualGuideIndex } from '../../features/visual-guides/VisualGuideIndex';

export const metadata = { title: '화면 자료집 | 다른 관리자' };

export default function AdminVisualGuidesPage() {
  return (
    <PageShell
      title="화면 자료집"
      rightSide={
        <Button
          as={Link}
          href="/visual-guides/new"
          variant="contained"
          color="primary"
          className="flex items-center gap-2"
        >
          <Plus size={16} />새 자료집
        </Button>
      }
    >
      <Suspense fallback={<AdminLoadingState />}>
        <VisualGuideIndex />
      </Suspense>
    </PageShell>
  );
}
