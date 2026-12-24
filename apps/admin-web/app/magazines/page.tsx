import { Button, Plus } from '@darun/ui';
import { AdminLoadingState, PageShell } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { Suspense } from 'react';
import { MagazinesList } from '../../features/magazines/MagazinesList/MagazinesList';

export const metadata = { title: '매거진 | 다른 관리자' };

export default function MagazineListPage() {
  return (
    <PageShell
      title="매거진"
      rightSide={
        <Button
          as={Link}
          href="/magazines/create"
          variant="contained"
          color="primary"
          className="flex items-center gap-2"
        >
          <Plus size={16} />새 매거진 작성
        </Button>
      }
    >
      <Suspense fallback={<AdminLoadingState />}>
        <MagazinesList />
      </Suspense>
    </PageShell>
  );
}
