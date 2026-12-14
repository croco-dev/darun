'use client';

import { Skeleton } from '@darun/ui';
import { ListPageLoading } from '../ListPageLoading';

// Mirrors the criterion chips and the result list that follows them.
export default function Loading() {
  return (
    <ListPageLoading testId="loading-feature-discovery">
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap gap-2">
          {['w-44', 'w-24', 'w-28', 'w-20'].map(width => (
            <Skeleton key={width} className={`h-10 ${width} rounded-full`} />
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={String(i)} className="h-36 w-full rounded-card-lg" />
          ))}
        </div>
      </div>
    </ListPageLoading>
  );
}
