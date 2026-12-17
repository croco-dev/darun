'use client';

import { Button, Chip, ExternalLink, cn, focusRingClassName, formatDate } from '@darun/ui';
import {
  AdminListBody,
  AdminListFilter,
  AdminListPager,
  AdminListSearch,
  AdminListToolbar,
  listButtonTouchClassName,
} from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useState } from 'react';
import { MagazineTranslationRecovery } from '../../llm-jobs/TranslationRecovery';
import { useMagazinesList } from './useMagazinesList';

const statusOptions = [
  { value: 'ALL', label: '전체' },
  { value: 'DRAFT', label: '초안' },
  { value: 'PUBLISHED', label: '발행' },
] as const;

function MagazineThumbnail({ src }: { src?: string | null }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || failedSrc === src) return <div aria-hidden="true" className="h-full w-full bg-muted" />;
  return (
    <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" onError={() => setFailedSrc(src)} />
  );
}

export const MagazinesList = bind(
  useMagazinesList,
  ({
    list,
    magazines,
    totalCount,
    endCursor,
    hasNextPage,
    loading,
    refreshing,
    error,
    retry,
    freshnessById,
    freshnessLoading,
    freshnessError,
    batchFieldMissing,
  }) => (
    <div className="flex min-w-0 flex-col gap-3">
      <AdminListToolbar>
        <AdminListSearch value={list.query} onSearch={list.setQuery} label="매거진 제목으로 검색" />
        <AdminListFilter
          legend="발행 상태"
          options={statusOptions}
          value={list.filter ?? 'ALL'}
          onChange={list.setFilter}
        />
      </AdminListToolbar>
      <AdminListBody
        noun="매거진"
        loading={loading}
        refreshing={refreshing}
        error={error}
        onRetry={retry}
        itemCount={magazines.length}
        narrowed={!!list.query || list.filter !== 'ALL'}
        onClearNarrowing={list.clearSearchAndFilter}
        pageNumber={list.pageNumber}
        onFirstPage={list.goFirst}
        emptyAction={
          <Button
            as={Link}
            href="/magazines/create"
            variant="contained"
            color="primary"
            size="sm"
            className={listButtonTouchClassName}
          >
            새 매거진 작성
          </Button>
        }
      >
        <ul aria-label="매거진 목록" className="divide-y divide-border">
          {magazines.map(item => {
            const isPublished = Boolean(item.publishedAt);
            const freshnessRows = freshnessById.get(item.id);
            return (
              <li key={item.id} className="flex items-start gap-3 p-4 transition-colors hover:bg-muted/40 sm:gap-4">
                <div className="aspect-[16/9] w-24 shrink-0 overflow-hidden rounded-lg border border-border bg-muted sm:w-32">
                  <MagazineThumbnail src={item.backgroundImageUrl} />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h3 className="min-w-0 text-base leading-snug">
                      <Link
                        href={`/magazines/edit?slug=${encodeURIComponent(item.slug)}`}
                        className={cn(
                          'inline-flex min-w-0 items-center break-words rounded-md font-semibold text-foreground [word-break:keep-all] hover:underline',
                          focusRingClassName
                        )}
                      >
                        {item.title}
                      </Link>
                    </h3>
                    <Chip color={isPublished ? 'success' : 'filledGray'} className="shrink-0">
                      {isPublished ? '발행' : '초안'}
                    </Chip>
                  </div>
                  {item.summary && (
                    <p className="line-clamp-1 text-sm text-muted-foreground [word-break:keep-all]">{item.summary}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span className="font-mono">/{item.slug}</span>
                    {item.author?.name && <span>· {item.author.name}</span>}
                    <span className="tabular-nums">
                      · {isPublished ? '발행' : '수정'} {formatDate(item.publishedAt ?? item.updatedAt)}
                    </span>
                    {isPublished && (
                      <a
                        href={`https://darun.io/ko/magazines/${encodeURIComponent(item.slug)}`}
                        target="_blank"
                        rel="noreferrer noopener"
                        className={cn(
                          'inline-flex items-center gap-0.5 rounded-sm px-1 py-0.5 font-medium text-foreground hover:underline',
                          focusRingClassName
                        )}
                        aria-label={`${item.title} 서비스 웹에서 보기 (새 창)`}
                      >
                        · 보기
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                  <MagazineTranslationRecovery
                    key={list.pageNumber}
                    entityId={item.id}
                    initial={
                      batchFieldMissing
                        ? undefined
                        : {
                            rows: freshnessRows,
                            loading: freshnessLoading,
                            error: freshnessError || (!freshnessLoading && !freshnessRows),
                          }
                    }
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </AdminListBody>
      {!loading && !error && (
        <AdminListPager
          noun="매거진"
          totalCount={totalCount}
          pageNumber={list.pageNumber}
          itemCount={magazines.length}
          hasNextPage={hasNextPage}
          loading={refreshing}
          onPrevious={list.goPrevious}
          onNext={() => list.goNext(endCursor)}
        />
      )}
    </div>
  )
);
