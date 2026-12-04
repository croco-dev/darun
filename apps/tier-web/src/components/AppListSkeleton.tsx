import { cardClassName } from '@/components/styles';
import { ContentArea, Skeleton } from '@darun/ui';

export function AppListSkeleton({ withSearch = false }: { withSearch?: boolean }) {
  return (
    <ContentArea as="div" className="py-8 md:py-10" aria-busy="true">
      <span className="sr-only" role="status">
        앱 목록을 불러오는 중입니다.
      </span>
      <div className="space-y-5 border-b border-border pb-6 md:pb-8">
        <Skeleton className="h-9 w-56 rounded-xl sm:h-10" />
        <Skeleton className="h-5 w-full max-w-md rounded-lg" />
        {withSearch && <Skeleton className="h-[5.5rem] w-full rounded-card" />}
      </div>
      <div className="grid gap-3 pt-6 md:grid-cols-2 md:pt-8">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className={`${cardClassName} flex items-center gap-3 p-3 sm:p-4`}>
            <Skeleton className="size-14 shrink-0 rounded-xl sm:size-16" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-12 rounded-md" />
              <Skeleton className="h-5 w-2/3 rounded-md" />
              <Skeleton className="h-4 w-full rounded-md" />
            </div>
          </div>
        ))}
      </div>
    </ContentArea>
  );
}
