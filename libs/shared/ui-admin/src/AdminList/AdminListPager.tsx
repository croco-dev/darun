'use client';

import { Button, ChevronLeft, ChevronRight } from '@darun/ui';
import { type MouseEvent } from 'react';
import { listButtonTouchClassName } from './touchTarget';
import { ADMIN_LIST_PAGE_SIZE } from './useAdminListParams';

type Props = {
  /** What the list counts, e.g. "서비스". */
  noun: string;
  totalCount: number;
  pageNumber: number;
  itemCount: number;
  hasNextPage: boolean;
  /** The next page is loading; the rows on screen still belong to the previous one. */
  loading?: boolean;
  onPrevious: () => void;
  onNext: () => void;
};

export function AdminListPager({
  noun,
  totalCount,
  pageNumber,
  itemCount,
  hasNextPage,
  loading,
  onPrevious,
  onNext,
}: Props) {
  const start = (pageNumber - 1) * ADMIN_LIST_PAGE_SIZE + 1;
  const end = start + itemCount - 1;
  const hasPreviousPage = pageNumber > 1;
  const paged = hasPreviousPage || hasNextPage;
  // An empty first page already says so in the list body.
  if (itemCount === 0 && !hasPreviousPage) return null;
  // The pager sits under up to a page of rows; the new page must start at its search and filters, not its last row.
  const turnPage = (turn: () => void) => (event: MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.closest('nav')?.parentElement?.scrollIntoView?.({ block: 'start' });
    turn();
  };
  return (
    <nav
      aria-label={`${noun} 목록 페이지`}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1"
    >
      <p className="text-sm text-muted-foreground tabular-nums">
        {paged && itemCount > 0 && !loading
          ? `${totalCount.toLocaleString()}개 중 ${start}–${end}번째`
          : `${totalCount.toLocaleString()}개`}
      </p>
      {paged && (
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="contained"
            color="secondary"
            size="sm"
            className={listButtonTouchClassName}
            disabled={loading || !hasPreviousPage}
            onClick={turnPage(onPrevious)}
          >
            <ChevronLeft size={16} aria-hidden="true" />
            이전
          </Button>
          <span className="min-w-14 text-center text-sm font-medium tabular-nums text-foreground">
            {pageNumber}페이지
          </span>
          <Button
            type="button"
            variant="contained"
            color="secondary"
            size="sm"
            className={listButtonTouchClassName}
            disabled={loading || !hasNextPage}
            onClick={turnPage(onNext)}
          >
            다음
            <ChevronRight size={16} aria-hidden="true" />
          </Button>
        </div>
      )}
    </nav>
  );
}
