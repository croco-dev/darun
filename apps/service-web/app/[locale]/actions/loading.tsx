'use client';

import { Skeleton } from '@darun/ui';
import { ListPageLoading } from '../ListPageLoading';

export default function Loading() {
  return (
    <ListPageLoading testId="loading-actions">
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-10 w-32 rounded-xl" />
        <Skeleton className="h-10 w-24 rounded-xl" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={String(i)} className="flex flex-col gap-2 rounded-card-lg border border-border p-4">
            <Skeleton className="h-5 w-32 rounded" />
            <Skeleton className="h-4 w-40 rounded" />
            <Skeleton className="h-4 w-56 max-w-full rounded" />
          </div>
        ))}
      </div>
    </ListPageLoading>
  );
}
