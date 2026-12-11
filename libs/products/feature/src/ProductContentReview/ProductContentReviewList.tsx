'use client';

import { Chip, cn, focusRingClassName } from '@darun/ui';
import { AdminListBody, AdminListFilter, AdminListPager, AdminListSearch, AdminListToolbar } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { contentReviewAnchor } from './ProductContentReviewPanel';
import { reviewStatusLabels } from './ReviewStatus';
import { useProductContentReviewList } from './useProductContentReviewList';

const filterOptions = [
  { value: 'ALL', label: '전체' },
  { value: 'UNREVIEWED', label: reviewStatusLabels.UNREVIEWED },
  { value: 'CHANGED', label: reviewStatusLabels.CHANGED },
  { value: 'DUE', label: '다음 확인일 도래' },
] as const;

const statusChipColors = {
  UNREVIEWED: 'filledGray',
  CHANGED: 'warning',
  CURRENT: 'success',
} as const;

export const ProductContentReviewList = bind(useProductContentReviewList, ProductContentReviewListView, {
  displayName: 'ProductContentReviewList',
});

function ProductContentReviewListView({
  list,
  items,
  totalCount,
  endCursor,
  hasNextPage,
  loading,
  refreshing,
  error,
  retry,
}: ReturnType<typeof useProductContentReviewList>) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <AdminListToolbar>
        <AdminListSearch value={list.query} onSearch={list.setQuery} label="서비스 이름으로 검색" />
        <AdminListFilter
          legend="검토 상태"
          options={filterOptions}
          value={list.filter ?? 'ALL'}
          onChange={list.setFilter}
        />
      </AdminListToolbar>
      <AdminListBody
        noun="서비스"
        loading={loading}
        refreshing={refreshing}
        error={error}
        onRetry={retry}
        itemCount={items.length}
        narrowed={!!list.query || list.filter !== 'ALL'}
        onClearNarrowing={list.clearSearchAndFilter}
        pageNumber={list.pageNumber}
        onFirstPage={list.goFirst}
      >
        <ul aria-label="서비스 검토 목록" className="divide-y divide-border">
          {items.map(item => (
            <li key={item.id}>
              <Link
                href={`/products/${encodeURIComponent(item.slug)}#${contentReviewAnchor}`}
                className={cn(
                  'flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-3 text-sm hover:bg-muted/60 [overflow-wrap:anywhere]',
                  focusRingClassName
                )}
              >
                <span className="min-w-0 font-medium text-foreground">{item.name}</span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Chip color={statusChipColors[item.status]}>{reviewStatusLabels[item.status]}</Chip>
                  {item.due && <Chip color="info">다음 확인일 도래</Chip>}
                  {item.nextReviewOn && (
                    <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                      다음 확인 <time dateTime={item.nextReviewOn}>{item.nextReviewOn}</time>
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </AdminListBody>
      {!loading && !error && (
        <AdminListPager
          noun="서비스 검토"
          totalCount={totalCount}
          pageNumber={list.pageNumber}
          itemCount={items.length}
          hasNextPage={hasNextPage}
          loading={refreshing}
          onPrevious={list.goPrevious}
          onNext={() => list.goNext(endCursor)}
        />
      )}
    </div>
  );
}
