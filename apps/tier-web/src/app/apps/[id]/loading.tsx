import { ContentArea, Skeleton } from '@darun/ui';

export default function Loading() {
  return (
    <ContentArea as="div" className="py-6 md:py-10" aria-busy="true">
      <span className="sr-only" role="status">
        앱 정보를 불러오는 중입니다.
      </span>
      <div className="space-y-6">
        <Skeleton className="h-10 w-28 rounded-lg" />
        <div className="flex flex-col gap-5 border-b border-border pb-8 sm:flex-row sm:items-start">
          <Skeleton className="size-20 shrink-0 rounded-[22%] sm:size-24" />
          <div className="min-w-0 flex-1 space-y-3">
            <Skeleton className="h-8 w-2/3 rounded-lg" />
            <Skeleton className="h-4 w-full max-w-2xl rounded-md" />
            <Skeleton className="h-4 w-5/6 max-w-2xl rounded-md" />
            <Skeleton className="h-4 w-32 rounded-md" />
            <Skeleton className="h-10 w-40 rounded-xl" />
          </div>
        </div>
      </div>
    </ContentArea>
  );
}
