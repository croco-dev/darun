import { Suspense } from 'react';
import { FlowExplorer } from '../../features/flows';
import { visualContainerClassName } from '../../features/layout/visualContainer';
import { VisualLayout } from '../VisualLayout';

export const metadata = {
  title: 'UX 플로 — 다른 Visual',
  alternates: { canonical: '/flows' },
};

function FlowExplorerSkeleton() {
  return (
    <div className="w-full py-5 md:py-8">
      <div className={visualContainerClassName('flex flex-col gap-5')}>
        <div className="h-8 w-64 animate-pulse rounded bg-surface-200 motion-reduce:animate-none" aria-hidden="true" />
        <span className="sr-only">플로 탐색을 준비하는 중</span>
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
