import { Skeleton } from '@darun/ui';
import { Suspense } from 'react';
import { AppExplorer } from '../../features/apps';
import { visualContainerClassName } from '../../features/layout/visualContainer';
import { buildPageMetadata } from '../pageMetadata';
import { VisualLayout } from '../VisualLayout';

export const metadata = buildPageMetadata({ title: '앱 — 다른 Visual', path: '/apps' });

function AppExplorerSkeleton() {
  return (
    <div className="w-full py-5 md:py-8">
      <div className={visualContainerClassName('flex flex-col gap-6')}>
        <Skeleton className="h-8 w-40 rounded" />
        <Skeleton className="h-12 w-full rounded-2xl" />
        <span className="sr-only">앱 탐색을 준비하는 중</span>
      </div>
    </div>
  );
}

export default function AppsPage() {
  return (
    <VisualLayout>
      <div className="w-full py-5 md:py-8">
        <div className={visualContainerClassName('flex flex-col gap-6')}>
          <Suspense fallback={<AppExplorerSkeleton />}>
            <AppExplorer />
          </Suspense>
        </div>
      </div>
    </VisualLayout>
  );
}
