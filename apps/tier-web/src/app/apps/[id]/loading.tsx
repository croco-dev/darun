import { cardClassName } from '@/components/styles';
import { ContentArea, Skeleton } from '@darun/ui';

export default function Loading() {
  return (
    <ContentArea as="div" className="py-6 md:py-10" aria-busy="true">
      <span className="sr-only" role="status">
        앱 정보를 불러오는 중입니다.
      </span>
      <div className="space-y-4">
        <Skeleton className="h-10 w-28 rounded-lg" />
        <div className={`${cardClassName} space-y-5 p-5 md:p-6`}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <Skeleton className="size-20 shrink-0 rounded-card sm:size-24" />
            <div className="flex-1 space-y-3">
              <Skeleton className="h-6 w-16 rounded-md" />
              <Skeleton className="h-8 w-2/3 rounded-lg" />
              <Skeleton className="h-4 w-full rounded-md" />
              <Skeleton className="h-4 w-5/6 rounded-md" />
            </div>
          </div>
          <Skeleton className="h-10 w-40 rounded-xl" />
        </div>
      </div>
    </ContentArea>
  );
}
