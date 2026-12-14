'use client';

import { ProductCardSkeleton } from '@darun/products-shell';
import { Skeleton } from '@darun/ui';
import { ListPageLoading } from '../../ListPageLoading';

export default function Loading() {
  return (
    <ListPageLoading
      testId="loading-tag"
      className="md:gap-8"
      heading={
        <div className="flex flex-col items-start gap-2">
          <Skeleton className="h-5 w-10 rounded-md" />
          <Skeleton className="h-8 w-40 rounded-lg sm:h-9 sm:w-52" />
          <Skeleton className="h-5 w-20 rounded" />
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 lg:gap-5">
        {Array.from({ length: 8 }).map((_, i) => (
          <ProductCardSkeleton key={String(i)} />
        ))}
      </div>
    </ListPageLoading>
  );
}
