'use client';

import { useQuery } from '@apollo/client/react';
import { AdminVisualGuideIndexDocument } from '@darun/provider-graphql';
import { Button, Chip, cn, focusRingClassName, formatDate } from '@darun/ui';
import {
  ADMIN_LIST_PAGE_SIZE,
  AdminListBody,
  AdminListFilter,
  AdminListPager,
  AdminListSearch,
  AdminListSortSelect,
  AdminListToolbar,
  listButtonTouchClassName,
  useAdminListParams,
} from '@darun/ui-admin';
import { Link } from '@darun/utils-router';

const statusFilters = ['ALL', 'DRAFT', 'PUBLISHED'] as const;
const sorts = ['NEWEST', 'RECENTLY_UPDATED'] as const;

const statusOptions = [
  { value: 'ALL', label: '전체' },
  { value: 'DRAFT', label: '초안' },
  { value: 'PUBLISHED', label: '발행' },
] as const;

const sortOptions = [
  { value: 'NEWEST', label: '최근 만든 순' },
  { value: 'RECENTLY_UPDATED', label: '최근 수정순' },
] as const;

export function VisualGuideIndex() {
  const list = useAdminListParams({ filters: statusFilters, sorts });
  const { data, previousData, loading, error, refetch } = useQuery(AdminVisualGuideIndexDocument, {
    variables: {
      first: ADMIN_LIST_PAGE_SIZE,
      after: list.after,
      query: list.query || undefined,
      published: list.filter === 'ALL' ? undefined : list.filter === 'PUBLISHED',
      sort: list.sort,
    },
    fetchPolicy: 'cache-and-network',
  });
  const page = (data ?? previousData)?.adminVisualGuideSummaries;
  const guides = page?.edges.map(edge => edge.node) ?? [];
  const initialLoading = loading && !page;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <AdminListToolbar>
        <AdminListSearch value={list.query} onSearch={list.setQuery} label="자료집 제목이나 주소로 검색" />
        <AdminListFilter
          legend="발행 상태"
          options={statusOptions}
          value={list.filter ?? 'ALL'}
          onChange={list.setFilter}
        />
        <AdminListSortSelect options={sortOptions} value={list.sort ?? 'NEWEST'} onChange={list.setSort} />
      </AdminListToolbar>
      <AdminListBody
        noun="자료집"
        loading={initialLoading}
        refreshing={loading && !!page}
        error={loading ? undefined : error}
        onRetry={() => void refetch().catch(() => {})}
        itemCount={guides.length}
        narrowed={!!list.query || list.filter !== 'ALL'}
        onClearNarrowing={list.clearSearchAndFilter}
        pageNumber={list.pageNumber}
        onFirstPage={list.goFirst}
        emptyDescription="공개 화면을 골라 선정 이유와 함께 묶어 보세요."
        emptyAction={
          <Button
            as={Link}
            href="/visual-guides/new"
            variant="contained"
            color="primary"
            size="sm"
            className={listButtonTouchClassName}
          >
            새 자료집
          </Button>
        }
      >
        <ul aria-label="자료집 목록" className="divide-y divide-border">
          {guides.map(guide => (
            <li
              key={guide.slug}
              className="relative flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-muted/60"
            >
              <Link
                href={`/visual-guides/${encodeURIComponent(guide.slug)}`}
                className={cn(
                  'min-w-0 break-words rounded-md font-semibold text-foreground [word-break:keep-all] after:absolute after:inset-0 hover:underline',
                  focusRingClassName
                )}
              >
                {guide.title}
              </Link>
              <Chip color={guide.published ? 'success' : 'filledGray'} className="shrink-0">
                {guide.published ? '발행' : '초안'}
              </Chip>
              <span className="ml-auto flex gap-2 text-xs text-muted-foreground">
                <span className="hidden font-mono sm:inline">/{guide.slug}</span>
                <span className="tabular-nums">수정 {formatDate(guide.updatedAt)}</span>
              </span>
            </li>
          ))}
        </ul>
      </AdminListBody>
      {!initialLoading && !(error && !loading) && (
        <AdminListPager
          noun="자료집"
          totalCount={page?.totalCount ?? 0}
          pageNumber={list.pageNumber}
          itemCount={guides.length}
          hasNextPage={page?.pageInfo.hasNextPage ?? false}
          loading={loading}
          onPrevious={list.goPrevious}
          onNext={() => list.goNext(page?.pageInfo.endCursor)}
        />
      )}
    </div>
  );
}
