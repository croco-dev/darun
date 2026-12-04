import { Skeleton } from '@darun/ui';
import { visualContainerClassName } from '../layout/visualContainer';

export function DetailPageSkeleton({ label }: { label: string }) {
  return (
    <div className="w-full py-5 md:py-8">
      <div className={visualContainerClassName('flex flex-col gap-5')} aria-busy="true">
        <div className="flex items-center gap-3">
          <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-3 w-24 rounded" />
            <Skeleton className="h-6 w-2/3 max-w-md rounded" />
          </div>
        </div>
        <Skeleton className="h-[min(60dvh,36rem)] w-full rounded-2xl" />
        <span role="status" className="sr-only">
          {label}
        </span>
      </div>
    </div>
  );
}
