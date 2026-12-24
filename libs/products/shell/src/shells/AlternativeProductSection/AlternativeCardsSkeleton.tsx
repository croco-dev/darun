import { Skeleton } from '@darun/ui';
import { alternativeCardClassName } from '../../components/AlternativeProductList/AlternativeProductList';

// Holds the height of the card list while it loads, so the footer does not jump into view and back out.
export function AlternativeCardsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className={alternativeCardClassName}>
          <div className="flex items-start gap-3">
            <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Skeleton className="h-5 w-36 rounded" />
              <Skeleton className="h-4 w-full max-w-sm rounded" />
            </div>
          </div>
          <Skeleton className="h-10 w-full rounded-lg" />
          <Skeleton className="h-10 w-28 self-end rounded-xl" />
        </div>
      ))}
    </div>
  );
}
