'use client';

import { ProductRowListSkeleton } from '@darun/products-shell';
import { Skeleton } from '@darun/ui';
import { ListPageLoading } from '../ListPageLoading';

export default function Loading() {
  return (
    <ListPageLoading testId="loading-recent" className="gap-8">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-6 w-28 rounded-lg" />
        <ProductRowListSkeleton rows={8} />
      </div>
    </ListPageLoading>
  );
}
