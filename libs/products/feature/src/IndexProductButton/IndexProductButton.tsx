'use client';

import { Button, ChevronRight, Chip, RefreshCw } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import { useIndexProductButton } from './useIndexProductButton';

const searchStatuses: Record<string, { label: string; color: 'success' | 'warning' | 'danger' | 'filledGray' }> = {
  completed: { label: '검색 반영됨', color: 'success' },
  pending: { label: '검색 반영 대기', color: 'filledGray' },
  failed: { label: '검색 반영 실패', color: 'danger' },
  not_required: { label: '검색 동기화 기록 없음', color: 'filledGray' },
};
const translationDispatchStatuses: Record<string, string> = {
  registered: '등록됨 (영어 번역 완료 아님)',
  not_required: '없음',
  superseded: '새 요청으로 대체됨',
};

export const IndexProductButton = bind(
  useIndexProductButton,
  ({ indexProduct, loading, error, syncStatus, retrySync, retrying }) => {
    const search = syncStatus ? searchStatuses[syncStatus.searchStatus] : undefined;
    const syncFailed = syncStatus?.searchStatus === 'failed' || syncStatus?.translationIntent?.status === 'failed';
    return (
      <div role="group" aria-label="검색 색인" className="min-w-0 space-y-1">
        {syncStatus && (
          <Chip color={search?.color ?? 'filledGray'}>{search?.label ?? `검색 ${syncStatus.searchStatus}`}</Chip>
        )}
        <details className="group text-xs" open={syncFailed || Boolean(error) || undefined}>
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1 text-muted-foreground hover:text-foreground xl:min-h-6 [&::-webkit-details-marker]:hidden">
            <ChevronRight
              size={14}
              aria-hidden="true"
              className="shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
            />
            검색 관리
          </summary>
          <div className="mt-1 space-y-2">
            <div className="flex flex-wrap items-center gap-1">
              <Button
                onClick={() => {
                  indexProduct().catch(() => {});
                }}
                disabled={loading}
                aria-busy={loading}
                title={error}
                variant="contained"
                color="secondary"
                size="sm"
                className="gap-2"
              >
                {loading ? (
                  <RefreshCw
                    size={14}
                    className="shrink-0 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : null}
                <span className="whitespace-nowrap" aria-live="polite">
                  {loading ? '동기화 대기 중...' : error ? '검색 동기화 재시도' : '검색 색인 갱신'}
                </span>
              </Button>
              {syncFailed && (
                <Button
                  type="button"
                  size="sm"
                  variant="contained"
                  color="secondary"
                  disabled={retrying}
                  onClick={() => void retrySync()}
                >
                  {retrying ? '재예약 중...' : '실패한 동기화 재시도'}
                </Button>
              )}
            </div>
            {syncStatus && (
              <dl
                className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 break-all text-muted-foreground"
                aria-label="동기화 세부 정보"
                aria-live="polite"
              >
                <dt>저장된 원문 revision</dt>
                <dd>{syncStatus.sourceRevision}</dd>
                <dt>검색 요청 revision</dt>
                <dd>{syncStatus.searchIntent?.sourceRevision ?? '-'}</dd>
                <dt>번역 등록</dt>
                <dd>
                  {translationDispatchStatuses[syncStatus.translationDispatchStatus] ??
                    syncStatus.translationDispatchStatus}{' '}
                  (revision {syncStatus.translationIntent?.sourceRevision ?? '-'})
                </dd>
                <dt>영어 번역 작업</dt>
                <dd>
                  {syncStatus.translationJobStatus ?? '없음'} / 전달 {syncStatus.translationJobDispatchStatus ?? '-'}
                </dd>
                {syncStatus.translationJobId && (
                  <>
                    <dt>번역 작업 ID</dt>
                    <dd>{syncStatus.translationJobId}</dd>
                  </>
                )}
              </dl>
            )}
          </div>
        </details>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
    );
  }
);
