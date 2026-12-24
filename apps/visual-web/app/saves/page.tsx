import { Skeleton } from '@darun/ui';
import { Suspense } from 'react';
import { visualContainerClassName } from '../../features/layout/visualContainer';
import { SavesExplorer } from '../../features/saves/SavesExplorer';
import { buildPageMetadata } from '../pageMetadata';
import { VisualLayout } from '../VisualLayout';

export const metadata = buildPageMetadata({ title: '저장함 — 다른 Visual', path: '/saves' });

function SavesExplorerSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-9 w-32 rounded" />
      <Skeleton className="h-4 w-72 max-w-full rounded" />
      <span role="status" className="sr-only">
        저장함을 불러오는 중이에요.
      </span>
    </div>
  );
}

export default function SavesPage() {
  return (
    <VisualLayout>
      <div className={visualContainerClassName('py-5 md:py-8')}>
        <Suspense fallback={<SavesExplorerSkeleton />}>
          <SavesExplorer />
        </Suspense>
      </div>
    </VisualLayout>
  );
}
