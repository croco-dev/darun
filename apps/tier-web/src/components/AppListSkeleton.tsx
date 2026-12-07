import { ContentArea, Skeleton } from '@darun/ui';

export function AppListSkeleton({ withSearch = false }: { withSearch?: boolean }) {
  return (
    <ContentArea as="div" className="py-8 md:py-10" aria-busy="true">
      <span className="sr-only" role="status">
        앱 목록을 불러오는 중입니다.
      </span>
      <div className="space-y-4 border-b border-border pb-6 md:pb-8">
        <Skeleton className="h-9 w-56 rounded-xl sm:h-10" />
        {withSearch ? (
          <Skeleton className="h-10 w-full max-w-xl rounded-xl" />
        ) : (
          <Skeleton className="h-5 w-full max-w-md rounded-lg" />
        )}
      </div>
      <div className="grid gap-3 pt-6 md:grid-cols-2 md:pt-8">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex items-center gap-3 rounded-card border border-border p-4">
            <Skeleton className="size-12 shrink-0 rounded-[22%]" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-1/2 rounded-md" />
              <Skeleton className="h-4 w-full rounded-md" />
            </div>
          </div>
        ))}
      </div>
    </ContentArea>
  );
}
