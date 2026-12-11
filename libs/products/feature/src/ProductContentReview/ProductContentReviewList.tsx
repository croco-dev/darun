'use client';

import type { AdminProductContentReviewFilter } from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminEmptyState, AdminErrorState, AdminLoadingState, AdminPanel, AdminSectionBody } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { contentReviewAnchor } from './ProductContentReviewPanel';
import { ReviewStatus } from './ReviewStatus';
import { useProductContentReviewList } from './useProductContentReviewList';

const filters: Record<AdminProductContentReviewFilter, string> = {
  ALL: '전체',
  UNREVIEWED: '검토 기록 없음',
  CHANGED: '검토 후 변경',
  DUE: '확인일 도래',
};

export const ProductContentReviewList = bind(useProductContentReviewList, ProductContentReviewListView, {
  displayName: 'ProductContentReviewList',
});

function ProductContentReviewListView({
  filter,
  page,
  loading,
  error,
  pageNumber,
  selectFilter,
  retry,
  previous,
  next,
}: ReturnType<typeof useProductContentReviewList>) {
  return (
    <AdminPanel>
      <AdminSectionBody>
        <fieldset className="flex flex-wrap gap-x-4 gap-y-2 border-b border-border pb-4">
          <legend className="mb-2 text-sm font-semibold text-foreground">검토 상태 필터</legend>
          {(Object.keys(filters) as AdminProductContentReviewFilter[]).map(value => (
            <label key={value} className="flex min-h-10 items-center gap-1.5 text-sm">
              <input
                type="radio"
                name="review-filter"
                checked={filter === value}
                onChange={() => selectFilter(value)}
              />
              {filters[value]}
            </label>
          ))}
        </fieldset>
        <div aria-live="polite">
          {loading ? (
            <AdminLoadingState title="검토 대상을 확인하는 중입니다." description="" />
          ) : error ? (
            <AdminErrorState
              title="검토 대상을 불러오지 못했습니다."
              error={error}
              action={
                <Button type="button" variant="contained" color="secondary" size="sm" onClick={retry}>
                  다시 조회
                </Button>
              }
            />
          ) : page?.items.length ? (
            <ul aria-label="서비스 검토 목록" className="divide-y divide-border">
              {page.items.map(item => (
                <li key={item.id}>
                  <Link
                    href={`/products/${encodeURIComponent(item.slug)}#${contentReviewAnchor}`}
                    className="block rounded-lg px-2 py-3 hover:bg-muted [overflow-wrap:anywhere]"
                  >
                    <span className="block font-semibold text-foreground underline-offset-2 hover:underline">
                      {item.name}
                    </span>
                    <span className="block text-sm text-muted-foreground">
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
          ) : (
            <AdminEmptyState
              title="이 조건에 맞는 서비스가 없습니다."
              description={filter === 'ALL' ? undefined : '다른 검토 상태를 골라 보세요.'}
            />
          )}
        </div>
        <nav
          aria-label="서비스 검토 목록 페이지"
          className="flex flex-wrap items-center gap-3 border-t border-border pt-3"
        >
          <Button
            type="button"
            variant="contained"
            color="secondary"
            size="sm"
            disabled={loading || pageNumber === 1}
            onClick={previous}
          >
            이전 페이지
          </Button>
          <span className="text-sm text-muted-foreground tabular-nums">{pageNumber} 페이지</span>
          <Button
            type="button"
            variant="contained"
            color="secondary"
            size="sm"
            disabled={loading || Boolean(error) || !page?.nextCursor}
            onClick={next}
          >
            다음 페이지
          </Button>
        </nav>
      </AdminSectionBody>
    </AdminPanel>
  );
}
