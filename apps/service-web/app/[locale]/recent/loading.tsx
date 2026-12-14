'use client';

import { ProductCardSkeleton } from '@darun/products-shell';
import { Skeleton } from '@darun/ui';
import { ListPageLoading } from '../ListPageLoading';

export default function Loading() {
  return (
    <ListPageLoading testId="loading-recent" className="gap-8">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-7 w-40 rounded-lg" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 lg:gap-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <ProductCardSkeleton key={String(i)} voteCount={false} />
          ))}
        </div>
      </div>
    </ListPageLoading>
  );
}
