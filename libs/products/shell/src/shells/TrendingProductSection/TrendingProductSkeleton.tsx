import { SectionWrapper, Skeleton } from '@darun/ui';
import { ProductCardSkeleton } from '../../components/ProductCard';

// Shared with the section so the skeleton and the four ranked cards keep the same grid.
export const trendingGridClassName = 'grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4 lg:gap-5';

export const TrendingProductSkeleton = () => {
  return (
    <SectionWrapper background="white" spacing="md" className="border-t border-border">
      <div
        data-testid="skel-trending"
        aria-busy="true"
        aria-live="polite"
        className="flex w-full flex-col gap-5 md:gap-6"
      >
        <div className="flex items-center justify-between">
          <Skeleton className="h-7 w-48 rounded-lg" />
          <Skeleton className="h-5 w-16 rounded" />
        </div>
        <div className={trendingGridClassName}>
          {Array.from({ length: 4 }).map((_, i) => (
            <ProductCardSkeleton key={String(i)} ranked />
          ))}
        </div>
      </div>
    </SectionWrapper>
  );
};
