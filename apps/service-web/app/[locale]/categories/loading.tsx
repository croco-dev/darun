'use client';

import { Skeleton } from '@darun/ui';
import { ListPageLoading } from '../ListPageLoading';

export default function Loading() {
  return (
    <ListPageLoading testId="loading-categories">
      <div className="flex flex-col gap-5">
        <div className="flex max-w-md flex-col gap-2">
          <Skeleton className="h-4 w-56 max-w-full rounded" />
          <Skeleton className="h-11 w-full rounded-lg" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={String(i)} className="flex min-h-11 items-center rounded-xl border border-border px-4 py-3">
              <Skeleton className="h-5 w-24 rounded" />
            </div>
          ))}
        </div>
      </div>
    </ListPageLoading>
  );
}
