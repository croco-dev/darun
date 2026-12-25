'use client';

import { Button, EmptyState, ImageOff, RefreshCw, Search, withObjectParticle } from '@darun/ui';
import { Link } from '@darun/utils-router';
import type { ReactNode } from 'react';
import { ListPagination } from './ListPagination';
import { SavedFilters } from './SavedFilters';
import type { ExplorerPagination } from './useExplorerQuery';

export type ExplorerShellState = {
  loading: boolean;
  queryLengthError: boolean;
  networkError: boolean;
  cards: unknown[];
  totalCount: number;
  /** A draft or an applied search/filter; offers the reset action. */
  hasFilters: boolean;
  /** Only filters already in the URL; decides whether an empty list means "no match". */
  hasAppliedFilters: boolean;
  onClearFilters: () => void;
  retry: () => void;
  pagination: ExplorerPagination;
};

export function ExplorerShell({
  state,
  hero,
  searchForm,
  filterDescription,
  skeleton,
  grid,
  resourceName,
  unitName,
  emptyTitle,
  resultsControls,
  emptyActions,
  emptyDescription = '검색어를 바꾸거나 필터를 줄여 보세요.',
  emptyActionsReplaceReset = false,
  filterError,
  children,
}: {
  state: ExplorerShellState;
  hero?: ReactNode;
  searchForm: ReactNode;
  filterDescription?: ReactNode;
  skeleton: ReactNode;
  grid: ReactNode;
  resourceName: string;
  unitName: string;
  /** Shown when nothing is listed and no search or filter is applied. */
  emptyTitle: string;
  resultsControls?: ReactNode;
  emptyActions?: ReactNode;
  /** Shown under the no-match title when a search or filter is applied. */
  emptyDescription?: string;
  /** The empty actions already undo every applied condition, so the reset button would repeat them. */
  emptyActionsReplaceReset?: boolean;
  filterError?: string;
  children?: ReactNode;
}) {
  const { pagination } = state;
  const onLaterPage = pagination.page !== 1;
  const backToFirstPage = onLaterPage && (
    <Button as={Link} href={pagination.firstHref} variant="shadow" color="secondary" size="sm" className="min-h-11">
      <span className="whitespace-nowrap">첫 페이지로</span>
    </Button>
  );

  let body: ReactNode;
  if (state.queryLengthError) {
    body = (
      <div role="alert">
        <EmptyState
          title="검색어는 100자 이하로 입력해 주세요."
          description="입력을 줄인 뒤 다시 검색해 주세요."
          className="rounded-2xl bg-muted"
          titleAs="p"
        />
      </div>
    );
  } else if (filterError) {
    body = (
      <div role="alert">
        <EmptyState title={filterError} className="rounded-2xl bg-muted" titleAs="p" />
      </div>
    );
  } else if (state.loading) {
    body = skeleton;
  } else if (state.networkError) {
    body = (
      <div role="alert">
        <EmptyState
          icon={<ImageOff size={22} />}
          title={`${withObjectParticle(resourceName)} 불러오지 못했어요.`}
          description="잠시 후 다시 시도해 주세요."
          titleAs="p"
          className="rounded-2xl bg-muted"
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                variant="contained"
                color="primary"
                size="sm"
                onClick={() => state.retry()}
                className="min-h-11 gap-1.5 motion-reduce:transform-none"
              >
                <RefreshCw size={16} className="shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">다시 시도</span>
              </Button>
              {backToFirstPage}
            </div>
          }
        />
      </div>
    );
  } else if (state.cards.length === 0) {
    body = (
      <EmptyState
        icon={<Search size={22} />}
        title={
          onLaterPage
            ? '이 페이지에는 결과가 없어요.'
            : state.hasAppliedFilters
              ? '조건에 맞는 결과가 없어요.'
              : emptyTitle
        }
        description={state.hasAppliedFilters && !onLaterPage ? emptyDescription : undefined}
        titleAs="p"
        className="rounded-2xl bg-muted"
        action={
          emptyActions || state.hasFilters || backToFirstPage ? (
            <div className="flex flex-col items-center gap-3">
              {emptyActions}
              {onLaterPage ? (
                backToFirstPage
              ) : emptyActionsReplaceReset ? null : state.hasFilters ? (
                <Button
                  type="button"
                  variant="shadow"
                  color="secondary"
                  size="sm"
                  onClick={() => state.onClearFilters()}
                  className="min-h-11 motion-reduce:transform-none"
                >
                  <span className="whitespace-nowrap">검색·필터 초기화</span>
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      />
    );
  } else {
    body = (
      <>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
            총 {state.totalCount.toLocaleString('ko-KR')}
            {unitName}
          </p>
          {resultsControls}
        </div>
        {grid}
        <ListPagination {...pagination} />
      </>
    );
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      {hero}
      {searchForm}
      {filterDescription}
      <SavedFilters
        key={pagination.firstHref}
        ready={!state.loading && !state.networkError && state.cards.length > 0}
        href={state.hasAppliedFilters && !state.queryLengthError && !filterError ? pagination.firstHref : undefined}
      >
        {body}
      </SavedFilters>
      {children}
    </div>
  );
}
