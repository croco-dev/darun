'use client';

import { ProductCardSkeleton } from '@darun/products-shell';
import { Skeleton } from '@darun/ui';

export const SearchProductListSkeleton = () => {
  return (
    <div aria-busy="true" aria-live="polite" className="flex flex-col gap-4">
      <Skeleton className="h-8 w-48 rounded-lg sm:h-9 sm:w-64" />
      <div className="flex items-center justify-between">
        <Skeleton className="h-6 w-28 rounded-lg" />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 lg:gap-5">
        {Array.from({ length: 8 }).map((_, i) => (
          <ProductCardSkeleton key={String(i)} voteCount={false} />
        ))}
      </div>
    </div>
  );
};
