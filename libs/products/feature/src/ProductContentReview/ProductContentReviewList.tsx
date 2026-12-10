'use client';

import { cn, focusRingClassName } from '@darun/ui';
import { AdminListBody, AdminListFilter, AdminListPager, AdminListSearch, AdminListToolbar } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { ReviewStatus } from './ReviewStatus';
import { useProductContentReviewList } from './useProductContentReviewList';

const filterOptions = [
  { value: 'ALL', label: '전체' },
  { value: 'UNREVIEWED', label: '검토 기록 없음' },
  { value: 'CHANGED', label: '검토 후 변경' },
  { value: 'DUE', label: '확인일 도래' },
] as const;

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
                href={`/products/${encodeURIComponent(item.slug)}#product-content-review`}
                className={cn(
                  'flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 hover:bg-muted/60 [overflow-wrap:anywhere]',
                  focusRingClassName
                )}
              >
                <span className="font-medium text-foreground">{item.name}</span>
                <span className="text-sm text-muted-foreground">
                  <ReviewStatus status={item.status} due={item.due} />
                  {item.nextReviewOn && (
                    <>
                      {' '}
                      · 다음 확인일 <time dateTime={item.nextReviewOn}>{item.nextReviewOn}</time>
                    </>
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
