'use client';

import { Skeleton } from '@darun/ui';
import { ListPageLoading } from '../ListPageLoading';

export default function Loading() {
  return (
    <ListPageLoading testId="loading-work-examples">
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-44 rounded-card-lg" />
        <Skeleton className="h-44 rounded-card-lg" />
      </div>
    </ListPageLoading>
  );
}
