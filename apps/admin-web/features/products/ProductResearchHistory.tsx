'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import {
  AdminProductResearchJobsOnProductResearchHistoryDocument,
  type AdminProductResearchJobsOnProductResearchHistoryQuery,
} from '@darun/provider-graphql';
import { Button, Chip, type ChipColor } from '@darun/ui';
import {
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  AdminPanel,
  listButtonTouchClassName,
} from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { useRef, useState } from 'react';
import { formatAsKst } from '../../lib/datetime';

gql`
  query AdminProductResearchJobsOnProductResearchHistory($after: String) {
    adminProductResearchJobs(after: $after) {
      jobs {
        id
        officialUrl
        status
        createdAt
      }
      nextCursor
    }
  }
`;

const statusBadges = new Map<string, { label: string; color: ChipColor }>([
  ['pending', { label: '대기 중', color: 'warning' }],
  ['in_progress', { label: '진행 중', color: 'info' }],
  ['completed', { label: '완료', color: 'success' }],
  ['failed', { label: '실패', color: 'danger' }],
]);

const loadingTitle = '조사 이력을 불러오는 중...';
const errorTitle = '조사 이력을 불러오지 못했습니다.';
const emptyTitle = '저장된 조사 작업이 없습니다.';

type ResearchJobs = AdminProductResearchJobsOnProductResearchHistoryQuery['adminProductResearchJobs']['jobs'];

function ResearchJobList({ jobs }: { jobs: ResearchJobs }) {
  return (
    <ul className="divide-y divide-border" aria-label="조사 작업">
      {jobs.map(job => {
        const badge = statusBadges.get(job.status);
        return (
          <li key={job.id}>
            <Link
              href={`/products/new?researchJobId=${encodeURIComponent(job.id)}`}
              className="block px-5 py-3 transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            >
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 text-sm font-semibold text-foreground [overflow-wrap:anywhere]">
                  {job.officialUrl}
                </span>
                <Chip color={badge?.color ?? 'outlineGray'} className="shrink-0">
                  {badge?.label ?? '상태 확인 필요'}
                </Chip>
              </span>
              <time dateTime={job.createdAt} className="mt-1 block text-xs tabular-nums text-muted-foreground">
                {formatAsKst(job.createdAt, 'YYYY-MM-DD HH:mm [KST]')}
              </time>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function ProductResearchHistory() {
  const [cursors, setCursors] = useState<string[]>([]);
  const results = useRef<HTMLDivElement>(null);
  const after = cursors.at(-1) ?? null;
  const { data, error, loading, refetch } = useQuery(AdminProductResearchJobsOnProductResearchHistoryDocument, {
    variables: { after },
    fetchPolicy: 'network-only',
  });
  const page = data?.adminProductResearchJobs;
  const nextCursor = page?.nextCursor;
  const pageNumber = cursors.length + 1;
  const statusMessage = loading
    ? loadingTitle
    : error
      ? errorTitle
      : page?.jobs.length
        ? `${pageNumber}페이지, 작업 ${page.jobs.length}개`
        : emptyTitle;

  return (
    <AdminPanel className="max-w-4xl overflow-hidden">
      <div role="status" className="sr-only">
        {statusMessage}
      </div>
      <div ref={results} role="region" aria-label="조사 작업 결과" tabIndex={-1}>
        {loading ? (
          <AdminLoadingState title={loadingTitle} />
        ) : error ? (
          <AdminErrorState
            title={errorTitle}
            action={
              <Button
                type="button"
                variant="contained"
                color="secondary"
                size="sm"
                onClick={() => {
                  results.current?.focus();
                  void refetch().catch(() => {});
                }}
              >
                다시 조회
              </Button>
            }
          />
        ) : page?.jobs.length ? (
          <ResearchJobList jobs={page.jobs} />
        ) : (
          <AdminEmptyState
            title={emptyTitle}
            action={
              <Button
                as={Link}
                href="/products/new"
                size="sm"
                variant="contained"
                color="primary"
                className={listButtonTouchClassName}
              >
                URL로 조사 요청
              </Button>
            }
          />
        )}
      </div>

      {(cursors.length > 0 || nextCursor) && (
        <nav
          aria-label="조사 이력 페이지"
          className="flex flex-wrap items-center justify-center gap-3 border-t border-border p-3"
        >
          <Button
            type="button"
            size="sm"
            variant="contained"
            color="secondary"
            aria-disabled={loading || cursors.length === 0}
            className="aria-disabled:opacity-50"
            onClick={() => {
              if (!loading && after !== null) {
                setCursors(current => (current.at(-1) === after ? current.slice(0, -1) : current));
              }
            }}
          >
            이전 페이지
          </Button>
          <span className="text-sm font-medium tabular-nums text-foreground">{pageNumber} 페이지</span>
          <Button
            type="button"
            size="sm"
            variant="contained"
            color="secondary"
            aria-disabled={loading || Boolean(error) || !nextCursor}
            className="aria-disabled:opacity-50"
            onClick={() => {
              if (!loading && !error && nextCursor) {
                setCursors(current => ((current.at(-1) ?? null) === after ? [...current, nextCursor] : current));
              }
            }}
          >
            다음 페이지
          </Button>
        </nav>
      )}
    </AdminPanel>
  );
}
