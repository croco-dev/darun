'use client';

import { Button, cn, withSubjectParticle } from '@darun/ui';
import type { ReactNode } from 'react';
import { AdminPanel } from '../AdminPanel';
import { AdminEmptyState, AdminErrorState, AdminLoadingState } from '../AdminState';
import { listButtonTouchClassName } from './touchTarget';

type Props = {
  /** What the list counts, e.g. "서비스". */
  noun: string;
  /** No result has arrived yet for the current search, filter and page. */
  loading: boolean;
  /** A newer result is on its way while the previous one stays on screen. */
  refreshing?: boolean;
  error?: unknown;
  onRetry: () => void;
  itemCount: number;
  /** A search or filter narrows the list, so an empty result does not mean nothing is registered. */
  narrowed: boolean;
  onClearNarrowing: () => void;
  pageNumber: number;
  onFirstPage: () => void;
  /** Shown only when nothing is registered at all. */
  emptyDescription?: string;
  emptyAction?: ReactNode;
  children: ReactNode;
};

function Empty({
  noun,
  narrowed,
  onClearNarrowing,
  pageNumber,
  onFirstPage,
  emptyDescription,
  emptyAction,
}: Omit<Props, 'loading' | 'refreshing' | 'error' | 'onRetry' | 'itemCount' | 'children'>) {
  // A later page can empty out when rows were removed after the admin opened it.
  if (pageNumber > 1) {
    return (
      <AdminEmptyState
        title={`이 페이지에 표시할 ${withSubjectParticle(noun)} 없습니다.`}
        action={
          <Button
            type="button"
            variant="contained"
            color="secondary"
            size="sm"
            className={listButtonTouchClassName}
            onClick={onFirstPage}
          >
            첫 페이지로
          </Button>
        }
      />
    );
  }
  if (narrowed) {
    return (
      <AdminEmptyState
        title={`조건에 맞는 ${withSubjectParticle(noun)} 없습니다.`}
        description="검색어나 상태를 바꿔 보세요."
        action={
          <Button
            type="button"
            variant="contained"
            color="secondary"
            size="sm"
            className={listButtonTouchClassName}
            onClick={onClearNarrowing}
          >
            조건 지우기
          </Button>
        }
      />
    );
  }
  return (
    <AdminEmptyState
      title={`등록된 ${withSubjectParticle(noun)} 없습니다.`}
      description={emptyDescription}
      action={emptyAction}
    />
  );
}

export function AdminListBody({ loading, refreshing, error, onRetry, itemCount, children, ...empty }: Props) {
  if (loading) {
    return (
      <AdminPanel>
        <AdminLoadingState title={`${empty.noun} 목록을 불러오는 중입니다.`} description="" />
      </AdminPanel>
    );
  }
  if (error) {
    return (
      <AdminPanel>
        <AdminErrorState
          title={`${empty.noun} 목록을 불러오지 못했습니다.`}
          error={error}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {/* A cursor the API rejects fails again on retry; the first page needs no cursor. */}
              {empty.pageNumber > 1 && (
                <Button
                  type="button"
                  variant="contained"
                  color="secondary"
                  size="sm"
                  className={listButtonTouchClassName}
                  onClick={empty.onFirstPage}
                >
                  첫 페이지로
                </Button>
              )}
              <Button
                type="button"
                variant="contained"
                color="secondary"
                size="sm"
                className={listButtonTouchClassName}
                onClick={onRetry}
              >
                다시 불러오기
              </Button>
            </div>
          }
        />
      </AdminPanel>
    );
  }
  return (
    <AdminPanel
      aria-busy={refreshing || undefined}
      className={cn('overflow-hidden transition-opacity motion-reduce:transition-none', refreshing && 'opacity-60')}
    >
      {itemCount > 0 ? children : <Empty {...empty} />}
    </AdminPanel>
  );
}
