'use client';

import { gql } from '@apollo/client';
import { useMutation } from '@apollo/client/react';
import { getProductDescriptionRequestId, acknowledgeProductDescriptionRequest } from '@darun/products-feature';
import {
  GetProductDescriptionJobsOnAdminDocument,
  GetTranslationJobsOnAdminDocument,
  ProductDescriptionJobRowOnAdminFragmentDoc,
  RetryProductDescriptionJobOnAdminDocument,
  RetryTranslationJobOnAdminDocument,
  TranslationJobRowOnAdminFragmentDoc,
  useFragment as readJobRows,
} from '@darun/provider-graphql';
import { Button, Chip, type ChipColor } from '@darun/ui';
import { Copy, Info, RefreshCw, RotateCw } from '@darun/ui';
import {
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  AdminModal,
  AdminPanel,
  useAdminListParams,
} from '@darun/ui-admin';
import { Link, usePathname, useRouter } from '@darun/utils-router';
import { notifications } from '@mantine/notifications';
import dayjs from 'dayjs';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { formatAsKst, parseAsUtc } from '../../lib/datetime';
import { PAGE_SIZE, useLlmJobPages } from './useLlmJobPages';

gql`
  fragment TranslationJobRowOnAdmin on TranslationJob {
    id
    entityType
    entityId
    locale
    status
    model
    message
    error
    createdAt
    updatedAt
  }
`;

gql`
  query GetTranslationJobsOnAdmin($status: String, $first: Int, $after: String) {
    translationJobPage(status: $status, first: $first, after: $after) {
      nextCursor
      jobs {
        id
        ...TranslationJobRowOnAdmin
      }
    }
  }
`;

gql`
  mutation RetryTranslationJobOnAdmin($id: String!) {
    retryTranslationJob(id: $id) {
      id
      entityType
      entityId
      locale
      status
      model
      message
      error
      createdAt
      updatedAt
    }
  }
`;

gql`
  fragment ProductDescriptionJobRowOnAdmin on ProductDescriptionJob {
    id
    productId
    productSlug
    status
    writerModel
    reviewerModel
    message
    error
    createdAt
    updatedAt
  }
`;

gql`
  query GetProductDescriptionJobsOnAdmin($status: String, $first: Int, $after: String) {
    productDescriptionJobPage(status: $status, first: $first, after: $after) {
      nextCursor
      jobs {
        id
        ...ProductDescriptionJobRowOnAdmin
      }
    }
  }
`;

gql`
  mutation RetryProductDescriptionJobOnAdmin($id: String!, $requestId: String) {
    retryProductDescriptionJob(id: $id, requestId: $requestId) {
      id
      productId
      productSlug
      status
      writerModel
      reviewerModel
      message
      error
      createdAt
      updatedAt
    }
  }
`;

export type UnifiedLlmJob = {
  id: string;
  jobType: 'translation' | 'description';
  jobTypeLabel: string;
  entityType: string;
  entityId: string;
  productSlug?: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed' | (string & {});
  model?: string | null;
  message?: string | null;
  error?: string | null;
  createdAt?: string | Date | null;
  updatedAt?: string | Date | null;
};

const JOB_TYPE_FILTERS = [
  { value: 'all', label: '전체 작업' },
  { value: 'translation', label: '영문 번역' },
  { value: 'description', label: 'AI 소개 생성' },
] as const;

const STATUS_FILTERS = [
  { value: 'all', label: '전체' },
  { value: 'failed', label: '실패' },
  { value: 'superseded', label: '폐기' },
  { value: 'in_progress', label: '진행 중' },
  { value: 'pending', label: '대기 중' },
  { value: 'completed', label: '완료' },
] as const;

const JOB_TYPES = JOB_TYPE_FILTERS.map(filter => filter.value);
const STATUSES = STATUS_FILTERS.map(filter => filter.value);

function formatKst(value?: string | Date | null): string {
  return formatAsKst(value, 'YY-MM-DD HH:mm:ss') ?? '-';
}

function formatDuration(createdAt?: string | Date | null, updatedAt?: string | Date | null) {
  if (!createdAt || !updatedAt) return '-';
  const start = parseAsUtc(createdAt);
  const end = parseAsUtc(updatedAt);
  if (!start || !end) return '-';
  const diffSec = end.diff(start, 'second');
  if (diffSec < 0) return '-';
  if (diffSec < 60) return `${diffSec}초`;
  const diffMin = Math.floor(diffSec / 60);
  const remainSec = diffSec % 60;
  return `${diffMin}분 ${remainSec}초`;
}

const STATUS_BADGES: Record<string, { label: string; color: ChipColor }> = {
  pending: { label: '대기 중', color: 'warning' },
  in_progress: { label: '진행 중', color: 'info' },
  completed: { label: '완료', color: 'success' },
  failed: { label: '실패', color: 'danger' },
  superseded: { label: '폐기', color: 'outlineGray' },
};

/** The service page opens a finished candidate and waits for a running one; it has nothing to show for the rest. */
const DESCRIPTION_LINK_LABELS: Record<string, string | undefined> = {
  pending: '진행 확인',
  in_progress: '진행 확인',
  completed: '후보 열기',
};

/** A retry can return a follow-up job that an earlier, unanswered request already started or finished. */
function notifyFollowUpJob(kind: '번역' | '소개', followUp: { id: string; status: string }) {
  if (followUp.status === 'failed') {
    notifications.show({
      title: `후속 ${kind} 작업 실패`,
      message: `${kind} 작업 (${followUp.id})이 실패했습니다. 목록에서 후속 작업을 재시도하세요.`,
      color: 'red',
    });
    return;
  }
  const isPending = followUp.status === 'pending';
  notifications.show({
    title: isPending ? '재시도 요청 성공' : `${kind} 작업 상태`,
    message: `${kind} 작업 (${followUp.id}) · ${STATUS_BADGES[followUp.status]?.label ?? followUp.status}`,
    color: isPending ? 'teal' : 'gray',
  });
}

async function refreshLists(refreshes: (() => Promise<void>)[]) {
  await Promise.all(
    refreshes.map(async refresh => {
      try {
        await refresh();
      } catch (error) {
        console.error('Failed to refetch LLM jobs', error);
      }
    })
  );
}

type JobHistory = { jobs: UnifiedLlmJob[]; hasMore: boolean };

function compareNewestFirst(a: UnifiedLlmJob, b: UnifiedLlmJob) {
  return (
    (dayjs(b.createdAt).valueOf() || 0) - (dayjs(a.createdAt).valueOf() || 0) ||
    b.id.localeCompare(a.id) ||
    b.jobType.localeCompare(a.jobType)
  );
}

/**
 * Merges two lists that are already newest first. It stops where a list runs out while the server still has more of it,
 * because the next row of that list could belong before anything left in the other one.
 */
function mergeNewestFirst(a: JobHistory, b: JobHistory): UnifiedLlmJob[] {
  const merged: UnifiedLlmJob[] = [];
  let aIndex = 0;
  let bIndex = 0;
  while (true) {
    const nextA = a.jobs[aIndex];
    const nextB = b.jobs[bIndex];
    if ((!nextA && a.hasMore) || (!nextB && b.hasMore)) return merged;
    if (nextA && (!nextB || compareNewestFirst(nextA, nextB) < 0)) {
      merged.push(nextA);
      aIndex += 1;
    } else if (nextB) {
      merged.push(nextB);
      bIndex += 1;
    } else {
      return merged;
    }
  }
}

function StatusBadge({ status }: { status: string }) {
  const badge = STATUS_BADGES[status];
  return (
    <Chip variant="circle" color={badge?.color ?? 'outlineGray'} className="whitespace-nowrap">
      {badge?.label ?? status}
    </Chip>
  );
}

export function LlmJobListSection() {
  const router = useRouter();
  const pathname = usePathname();
  const retryRequestRef = useRef(0);
  const latestDescriptionRetryRef = useRef(0);
  const activeRetries = useRef(new Set<string>());
  // Kept in the URL so returning from a job's product page or sharing the link shows the same failures.
  const jobTypeParams = useAdminListParams({ filters: JOB_TYPES, filterParam: 'type' });
  const statusParams = useAdminListParams({ filters: STATUSES });
  const jobTypeFilter = jobTypeParams.filter ?? 'all';
  const statusFilter = statusParams.filter ?? 'all';
  const [selectedErrorJob, setSelectedErrorJob] = useState<UnifiedLlmJob | null>(null);
  const [retryingKeys, setRetryingKeys] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const retries = activeRetries.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 경로가 바뀌면 이전 화면의 재시도 표시를 초기화한다.
    setRetryingKeys(new Set());
    return () => {
      retryRequestRef.current += 1;
      retries.clear();
    };
  }, [pathname]);
  const paginationScope = `${pathname}:${jobTypeFilter}:${statusFilter}`;
  const [mergedWindow, setMergedWindow] = useState({ scope: paginationScope, size: PAGE_SIZE });
  if (mergedWindow.scope !== paginationScope) setMergedWindow({ scope: paginationScope, size: PAGE_SIZE });
  const translation = useLlmJobPages(GetTranslationJobsOnAdminDocument, 'translationJobPage', {
    scope: paginationScope,
    status: statusFilter === 'all' ? undefined : statusFilter,
    skip: jobTypeFilter === 'description',
  });
  const description = useLlmJobPages(GetProductDescriptionJobsOnAdminDocument, 'productDescriptionJobPage', {
    scope: paginationScope,
    status: statusFilter === 'all' ? undefined : statusFilter,
    skip: jobTypeFilter === 'translation',
  });
  const translationLoading = translation.loading;
  const descriptionLoading = description.loading;
  const isReading = translationLoading || descriptionLoading;

  const [retryTranslation] = useMutation(RetryTranslationJobOnAdminDocument);
  const [retryDescription] = useMutation(RetryProductDescriptionJobOnAdminDocument);

  const translationJobs: UnifiedLlmJob[] = readJobRows(TranslationJobRowOnAdminFragmentDoc, translation.rows).map(
    j => ({
      id: j.id,
      jobType: 'translation',
      jobTypeLabel: j.entityType === 'Product' ? '상품 영문 번역' : `${j.entityType} 번역`,
      entityType: j.entityType,
      entityId: j.entityId,
      status: j.status,
      model: j.model,
      message: j.message,
      error: j.error,
      createdAt: j.createdAt,
      updatedAt: j.updatedAt,
    })
  );

  const descriptionJobs: UnifiedLlmJob[] = readJobRows(
    ProductDescriptionJobRowOnAdminFragmentDoc,
    description.rows
  ).map(j => ({
    id: j.id,
    jobType: 'description',
    jobTypeLabel: '상품 AI 소개 생성',
    entityType: 'Product',
    entityId: j.productId,
    productSlug: j.productSlug,
    status: j.status,
    model:
      j.writerModel && j.reviewerModel && j.writerModel !== j.reviewerModel
        ? `${j.writerModel} / ${j.reviewerModel}`
        : (j.writerModel ?? j.reviewerModel ?? null),
    message: j.message,
    error: j.error,
    createdAt: j.createdAt,
    updatedAt: j.updatedAt,
  }));

  let orderedJobs: UnifiedLlmJob[] = [];
  if (jobTypeFilter === 'translation') {
    orderedJobs = translationJobs;
  } else if (jobTypeFilter === 'description') {
    orderedJobs = descriptionJobs;
  } else {
    orderedJobs = mergeNewestFirst(
      { jobs: translationJobs, hasMore: translation.hasMore },
      { jobs: descriptionJobs, hasMore: description.hasMore }
    );
  }
  const jobs = jobTypeFilter === 'all' ? orderedJobs.slice(0, mergedWindow.size) : orderedJobs;

  const isLoading =
    (translationLoading && translationJobs.length === 0) || (descriptionLoading && descriptionJobs.length === 0);
  const queryError = translation.error || description.error;
  const hasUnreadPages = translation.hasMore || description.hasMore;
  const readyCount = orderedJobs.length - jobs.length;
  const hasMore = hasUnreadPages || readyCount > 0;
  const nextCountLabel =
    hasUnreadPages && readyCount < PAGE_SIZE ? `최대 ${PAGE_SIZE}건` : `+${Math.min(readyCount, PAGE_SIZE)}건`;

  const loadMore = async () => {
    setMergedWindow({ scope: paginationScope, size: jobs.length + PAGE_SIZE });
    const shownTranslations = jobs.filter(job => job.jobType === 'translation').length;
    const lists = [
      { loadMore: translation.loadMore, readyCount: translationJobs.length - shownTranslations },
      { loadMore: description.loadMore, readyCount: descriptionJobs.length - (jobs.length - shownTranslations) },
    ];
    await Promise.all(
      lists.map(async list => {
        // The next page of the merged list takes at most this many rows from either type.
        if (list.readyCount >= PAGE_SIZE) return;
        try {
          await list.loadMore();
        } catch {
          notifications.show({
            title: '목록 조회 실패',
            message: '작업을 더 불러오지 못했습니다. 다시 시도해 주세요.',
            color: 'red',
          });
        }
      })
    );
  };

  const refetchAll = useCallback(
    () => refreshLists([translation.refresh, description.refresh]),
    [translation.refresh, description.refresh]
  );

  const refreshAfterRetry = useRef(refetchAll);
  useLayoutEffect(() => {
    // A read already in flight may have started before the retry was accepted.
    refreshAfterRetry.current = () =>
      refreshLists([translation.refreshAfterCurrentRead, description.refreshAfterCurrentRead]);
  }, [translation.refreshAfterCurrentRead, description.refreshAfterCurrentRead]);

  // Auto-polling when active jobs exist
  const hasActiveJobs = jobs.some(j => j.status === 'pending' || j.status === 'in_progress');
  useEffect(() => {
    if (!hasActiveJobs) return;
    const timer = setInterval(() => {
      void refetchAll();
    }, 3000);
    return () => clearInterval(timer);
  }, [hasActiveJobs, jobTypeFilter, refetchAll]);

  const handleRetry = async (job: UnifiedLlmJob) => {
    const key = `${job.jobType}:${job.id}`;
    if (activeRetries.current.has(key)) return;
    const request = retryRequestRef.current;
    const isCurrent = () => retryRequestRef.current === request;
    activeRetries.current.add(key);
    setRetryingKeys(new Set(activeRetries.current));
    try {
      if (job.jobType === 'translation') {
        const response = await retryTranslation({
          variables: { id: job.id },
        });
        if (!isCurrent()) return;
        const retry = response.data?.retryTranslationJob;
        if (!retry) throw new Error('번역 작업을 확인하지 못했습니다.');
        notifyFollowUpJob('번역', retry);
      } else {
        const navigation = ++latestDescriptionRetryRef.current;
        const requestId = getProductDescriptionRequestId({
          retryJobId: job.id,
        });
        const response = await retryDescription({
          variables: { id: job.id, requestId },
        });
        const retry = response.data?.retryProductDescriptionJob;
        if (retry?.id) acknowledgeProductDescriptionRequest({ retryJobId: job.id }, requestId);
        if (!isCurrent()) return;
        if (!retry) throw new Error('새 소개 작업을 확인하지 못했습니다.');
        if (latestDescriptionRetryRef.current === navigation && DESCRIPTION_LINK_LABELS[retry.status]) {
          router.push(
            `/products/${encodeURIComponent(retry.productSlug)}?descriptionJobId=${encodeURIComponent(retry.id)}`
          );
        }
        notifyFollowUpJob('소개', retry);
      }
      await refreshAfterRetry.current();
      if (!isCurrent()) return;
    } catch (err) {
      if (!isCurrent()) return;
      notifications.show({
        title: '재시도 요청 실패',
        message: `${job.jobTypeLabel} (${job.id}): ${err instanceof Error ? err.message : '알 수 없는 오류가 발생했습니다.'}`,
        color: 'red',
      });
    } finally {
      if (retryRequestRef.current === request) {
        activeRetries.current.delete(key);
        setRetryingKeys(new Set(activeRetries.current));
      }
    }
  };

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notifications.show({
        message: `${label} 복사되었습니다.`,
        color: 'dark',
      });
    } catch {
      notifications.show({
        message: '클립보드 복사에 실패했습니다.',
        color: 'red',
      });
    }
  };

  let listWithoutJobs = (
    <AdminPanel className="p-8">
      <AdminEmptyState
        title="등록된 LLM 작업이 없습니다."
        description={
          statusFilter !== 'all'
            ? `'${STATUS_FILTERS.find(f => f.value === statusFilter)?.label}' 상태인 작업이 없습니다.`
            : '서비스 상세 등에서 영문 번역이나 AI 소개 생성을 요청하면 작업이 등록됩니다.'
        }
      />
    </AdminPanel>
  );
  if (isLoading) {
    listWithoutJobs = (
      <AdminPanel>
        <AdminLoadingState />
      </AdminPanel>
    );
  } else if (queryError) {
    listWithoutJobs = (
      <AdminPanel>
        <AdminErrorState
          error={queryError}
          action={
            <Button type="button" onClick={() => void refetchAll()} variant="contained" color="primary">
              <span className="whitespace-nowrap">다시 시도</span>
            </Button>
          }
        />
      </AdminPanel>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Header controls: Job Types + Status Filters + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Job Type Selector */}
          <div
            role="group"
            aria-label="작업 유형 필터"
            className="flex flex-wrap gap-0.5 rounded-lg border border-border-strong bg-background p-0.75"
          >
            {JOB_TYPE_FILTERS.map(typeFilter => {
              const isActive = jobTypeFilter === typeFilter.value;
              return (
                <button
                  key={typeFilter.value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => jobTypeParams.setFilter(typeFilter.value)}
                  className={`inline-flex min-h-8 cursor-pointer items-center rounded-md px-3 text-sm font-medium transition-colors select-none motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 ${
                    isActive ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {typeFilter.label}
                </button>
              );
            })}
          </div>

          {/* Status Filters */}
          <div
            role="group"
            aria-label="작업 상태 필터"
            className="flex flex-wrap gap-0.5 rounded-lg border border-border-strong bg-background p-0.75"
          >
            {STATUS_FILTERS.map(filter => {
              const isActive = statusFilter === filter.value;
              return (
                <button
                  key={filter.value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => statusParams.setFilter(filter.value)}
                  className={`inline-flex min-h-8 cursor-pointer items-center rounded-md px-3 text-sm font-medium transition-colors select-none motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 ${
                    isActive ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {hasActiveJobs && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground select-none whitespace-nowrap">
              <RotateCw size={12} className="animate-spin shrink-0 motion-reduce:animate-none" aria-hidden="true" />
              실시간 갱신 중
            </span>
          )}
          <Button
            type="button"
            variant="contained"
            color="secondary"
            size="sm"
            onClick={() => void refetchAll()}
            disabled={isReading}
            className="inline-flex items-center gap-1.5 motion-reduce:transform-none"
          >
            <RefreshCw
              size={13}
              className={`shrink-0 ${isReading ? 'animate-spin motion-reduce:animate-none' : ''}`}
              aria-hidden="true"
            />
            <span className="whitespace-nowrap">새로고침</span>
          </Button>
        </div>
      </div>

      {Boolean(queryError) && jobs.length > 0 && (
        <AdminPanel>
          <AdminErrorState
            title="일부 작업 목록을 조회하지 못했습니다."
            error={queryError}
            action={
              <Button
                type="button"
                onClick={() => void refetchAll()}
                disabled={isReading}
                variant="contained"
                color="secondary"
                size="sm"
              >
                <span className="whitespace-nowrap">다시 시도</span>
              </Button>
            }
          />
        </AdminPanel>
      )}

      {/* Jobs table */}
      {jobs.length === 0 ? (
        listWithoutJobs
      ) : (
        <AdminPanel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1240px] border-collapse table-fixed">
              <thead>
                <tr className="border-b border-border">
                  <th
                    scope="col"
                    className="w-28 whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium text-muted-foreground"
                  >
                    작업 ID
                  </th>
                  <th
                    scope="col"
                    className="w-36 whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium text-muted-foreground"
                  >
                    작업 유형
                  </th>
                  <th
                    scope="col"
                    className="w-36 whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium text-muted-foreground"
                  >
                    대상 엔티티
                  </th>
                  <th
                    scope="col"
                    className="w-24 whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium text-muted-foreground"
                  >
                    상태
                  </th>
                  <th
                    scope="col"
                    className="w-44 whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium text-muted-foreground"
                  >
                    LLM 모델
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium text-muted-foreground"
                  >
                    메시지 / 에러
                  </th>
                  <th
                    scope="col"
                    className="w-36 whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium text-muted-foreground"
                  >
                    요청 일시
                  </th>
                  <th
                    scope="col"
                    className="w-20 whitespace-nowrap px-4 py-2.5 text-right text-xs font-medium text-muted-foreground"
                  >
                    소요
                  </th>
                  <th
                    scope="col"
                    className="w-24 whitespace-nowrap px-4 py-2.5 text-right text-xs font-medium text-muted-foreground"
                  >
                    액션
                  </th>
                </tr>
              </thead>
              <tbody>
                {jobs.map(job => {
                  const isRetrying = retryingKeys.has(`${job.jobType}:${job.id}`);
                  const descriptionLinkLabel =
                    job.jobType === 'description' && job.productSlug ? DESCRIPTION_LINK_LABELS[job.status] : undefined;
                  const hasError = job.status !== 'completed' && Boolean(job.error);

                  return (
                    <tr
                      key={`${job.jobType}-${job.id}`}
                      className="border-b border-border transition-colors last:border-b-0 hover:bg-muted/60"
                    >
                      {/* ID */}
                      <td className="px-4 py-2.5 text-xs font-mono text-foreground tabular-nums">
                        <div className="flex items-center gap-1" title={job.id}>
                          <span>{job.id.slice(0, 8)}</span>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(job.id, '작업 ID가')}
                            className="rounded p-1 text-muted-foreground hover:text-foreground transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                            title="전체 ID 복사"
                            aria-label="작업 ID 복사"
                          >
                            <Copy size={12} className="shrink-0" aria-hidden="true" />
                          </button>
                        </div>
                      </td>

                      {/* Type */}
                      <td className="px-4 py-2.5 text-xs font-medium text-foreground">
                        <span className="block truncate">{job.jobTypeLabel}</span>
                      </td>

                      {/* Entity ID */}
                      <td className="px-4 py-2.5 text-xs font-mono text-muted-foreground truncate">
                        <div className="flex items-center gap-1" title={`${job.entityType}: ${job.entityId}`}>
                          <span className="truncate">{job.entityId}</span>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(job.entityId, '엔티티 ID가')}
                            className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                            title="엔티티 ID 복사"
                            aria-label="엔티티 ID 복사"
                          >
                            <Copy size={12} className="shrink-0" aria-hidden="true" />
                          </button>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-2.5 text-xs">
                        <StatusBadge status={job.status} />
                      </td>

                      {/* LLM Model */}
                      <td
                        className="px-4 py-2.5 text-xs font-mono text-muted-foreground truncate"
                        title={job.model ?? undefined}
                      >
                        <span className="truncate">{job.model || '—'}</span>
                      </td>

                      {/* Message / Error */}
                      <td className="px-4 py-2.5 text-xs">
                        {job.status === 'superseded' ? (
                          <span className="text-muted-foreground line-clamp-2">
                            원문 변경으로 폐기됨 · {job.message || '해당 서비스에서 다시 생성해 주세요.'}
                          </span>
                        ) : hasError ? (
                          <div className="flex items-start gap-1.5">
                            <button
                              type="button"
                              className="cursor-pointer rounded-sm text-left font-medium text-destructive line-clamp-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/60 focus-visible:ring-offset-1"
                              onClick={() => setSelectedErrorJob(job)}
                              title="클릭하여 상세 에러 확인"
                              aria-label={typeof job.error === 'string' ? job.error.slice(0, 200) : 'View error detail'}
                            >
                              {job.error}
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedErrorJob(job)}
                              className="mt-0.5 shrink-0 text-destructive/80 hover:text-destructive"
                              title="에러 상세 보기"
                              aria-label="에러 상세 보기"
                            >
                              <Info size={13} className="shrink-0" aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-muted-foreground line-clamp-1">{job.message || '—'}</span>
                        )}
                      </td>

                      {/* Requested At (KST) */}
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs tabular-nums text-muted-foreground">
                        {formatKst(job.createdAt)}
                      </td>

                      {/* Duration */}
                      <td className="whitespace-nowrap px-4 py-2.5 text-right text-xs font-mono tabular-nums text-muted-foreground">
                        {formatDuration(job.createdAt, job.updatedAt)}
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-2.5 text-right text-xs">
                        <div className="flex flex-col items-end gap-1">
                          {job.productSlug && descriptionLinkLabel && (
                            <Link
                              href={`/products/${encodeURIComponent(job.productSlug)}?descriptionJobId=${encodeURIComponent(job.id)}`}
                              className="font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                              aria-label={`${job.id} 소개 ${descriptionLinkLabel}`}
                            >
                              {descriptionLinkLabel}
                            </Link>
                          )}
                          {job.status === 'failed' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="contained"
                              color="secondary"
                              onClick={() => void handleRetry(job)}
                              disabled={isRetrying}
                              className="inline-flex items-center gap-1 py-1 px-2.5 text-xs"
                            >
                              <RotateCw
                                size={11}
                                className={`shrink-0 ${isRetrying ? 'animate-spin motion-reduce:animate-none' : ''}`}
                                aria-hidden="true"
                              />
                              <span className="whitespace-nowrap">재시도</span>
                            </Button>
                          ) : job.status === 'pending' || job.status === 'in_progress' ? (
                            <span className="whitespace-nowrap text-xs font-medium text-warning">처리 중</span>
                          ) : !descriptionLinkLabel ? (
                            <span className="text-xs text-muted-foreground/60">—</span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </AdminPanel>
      )}

      {/* Each job type keeps an independent continuation position. */}
      {jobs.length > 0 && (
        <div className="flex items-center justify-between gap-3 px-1">
          <span className="text-sm text-muted-foreground tabular-nums">
            현재 {jobs.length.toLocaleString()}건 표시 중
          </span>
          {hasMore ? (
            <Button
              type="button"
              variant="contained"
              color="secondary"
              size="sm"
              onClick={() => void loadMore()}
              disabled={isReading}
            >
              <span className="whitespace-nowrap">더 보기 ({nextCountLabel})</span>
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground" role="status">
              마지막 작업입니다.
            </span>
          )}
        </div>
      )}

      {/* Error Details Modal */}
      {selectedErrorJob && (
        <AdminModal
          opened={Boolean(selectedErrorJob)}
          onClose={() => setSelectedErrorJob(null)}
          title="LLM 작업 에러 상세"
          maxWidth="max-w-2xl"
        >
          <div className="flex flex-col gap-4">
            <dl className="grid gap-3 rounded-lg border border-border bg-muted/60 p-3.5 text-xs sm:grid-cols-3">
              <div className="min-w-0">
                <dt className="text-muted-foreground">작업 ID</dt>
                <dd className="mt-0.5 break-all font-mono font-semibold text-foreground">{selectedErrorJob.id}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground">작업 유형</dt>
                <dd className="mt-0.5 font-semibold text-foreground">{selectedErrorJob.jobTypeLabel}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground">{selectedErrorJob.entityType} ID</dt>
                <dd className="mt-0.5 break-all font-mono font-semibold text-foreground">
                  {selectedErrorJob.entityId}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-foreground">에러 메시지</span>
              <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap break-all rounded-lg border border-border bg-muted p-3 font-mono text-xs text-foreground">
                {selectedErrorJob.error || '에러 내용이 없습니다.'}
              </pre>
            </div>

            {selectedErrorJob.model && (
              <div className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-foreground">사용 모델</span>
                <p className="break-all font-mono text-xs text-muted-foreground">{selectedErrorJob.model}</p>
              </div>
            )}

            {selectedErrorJob.message && (
              <div className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-foreground">상태 메시지</span>
                <p className="text-xs text-muted-foreground">{selectedErrorJob.message}</p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <Button
                type="button"
                variant="contained"
                color="secondary"
                size="sm"
                onClick={() => copyToClipboard(selectedErrorJob.error || '', '에러 내용이')}
                className="inline-flex items-center gap-1.5 motion-reduce:transform-none"
              >
                <Copy size={13} className="shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">에러 복사</span>
              </Button>

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="contained"
                  color="secondary"
                  size="sm"
                  onClick={() => setSelectedErrorJob(null)}
                >
                  <span className="whitespace-nowrap">닫기</span>
                </Button>
                {selectedErrorJob.status === 'failed' && (
                  <Button
                    type="button"
                    variant="contained"
                    color="primary"
                    size="sm"
                    disabled={retryingKeys.has(`${selectedErrorJob.jobType}:${selectedErrorJob.id}`)}
                    onClick={() => {
                      const job = selectedErrorJob;
                      setSelectedErrorJob(null);
                      void handleRetry(job);
                    }}
                    className="inline-flex items-center gap-1.5 motion-reduce:transform-none"
                  >
                    <RotateCw size={13} className="shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">지금 재시도</span>
                  </Button>
                )}
              </div>
            </div>
          </div>
        </AdminModal>
      )}
    </div>
  );
}
