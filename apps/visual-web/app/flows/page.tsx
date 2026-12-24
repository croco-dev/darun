import { Skeleton } from '@darun/ui';
import { Suspense } from 'react';
import { FlowExplorer } from '../../features/flows';
import { visualContainerClassName } from '../../features/layout/visualContainer';
import { buildPageMetadata } from '../pageMetadata';
import { VisualLayout } from '../VisualLayout';

export const metadata = buildPageMetadata({ title: 'UX 플로우 — 다른 Visual', path: '/flows' });

function FlowExplorerSkeleton() {
  return (
    <div className="w-full py-5 md:py-8">
      <div className={visualContainerClassName('flex flex-col gap-5')}>
        <Skeleton className="h-8 w-40 rounded" />
        <Skeleton className="h-12 w-full rounded-2xl" />
        <span className="sr-only">플로우 탐색을 준비하는 중</span>
      </div>
    </div>
  );
}

export default function FlowsPage() {
  return (
    <VisualLayout>
      <Suspense fallback={<FlowExplorerSkeleton />}>
        <FlowExplorer />
      </Suspense>
    </VisualLayout>
  );
}
