'use client';

import { useQuery } from '@apollo/client/react';
import { GetProductDescriptionJobsOnAdminDocument, GetTranslationJobsOnAdminDocument } from '@darun/provider-graphql';
import { ChevronRight, Skeleton } from '@darun/ui';
import { Link } from '@darun/utils-router';

const PAGE_SIZE = 20;

function formatCount(count: number, hasMore: boolean) {
  return hasMore ? `${count}+` : String(count);
}

type FailedCountState = {
  loading: boolean;
  error: unknown;
  retry: () => void;
  count: string | null;
  hasFailures: boolean;
};

function summarize(
  page: { jobs: readonly unknown[]; nextCursor?: string | null } | undefined,
  query: { loading: boolean; error?: unknown; refetch: () => Promise<unknown> }
): FailedCountState {
  return {
    loading: query.loading,
    error: query.error,
    retry: () => void query.refetch().catch(() => {}),
    count: page ? formatCount(page.jobs.length, Boolean(page.nextCursor)) : null,
    hasFailures: Boolean(page && page.jobs.length > 0),
  };
}

function Row({ label, state }: { label: string; state: FailedCountState }) {
  return (
    <li className="flex min-h-14 items-center justify-between gap-4 px-5 py-3">
      <span className="text-sm text-foreground">{label}</span>
      {state.loading ? (
        <Skeleton className="h-5 w-10 rounded" />
      ) : state.error ? (
        <span className="flex items-center gap-2 text-sm text-destructive">
          불러오지 못했습니다
          <button
            type="button"
            onClick={state.retry}
            className="rounded-md px-2 py-1 font-medium text-foreground underline underline-offset-2 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            다시 시도
          </button>
        </span>
      ) : (
        <span
          className={`text-sm font-semibold tabular-nums ${state.hasFailures ? 'text-destructive' : 'text-muted-foreground'}`}
        >
          {state.count}건
        </span>
      )}
    </li>
  );
}

export function FailedJobsSummary() {
  const options = { variables: { status: 'failed', first: PAGE_SIZE }, fetchPolicy: 'network-only' } as const;
  const translationQuery = useQuery(GetTranslationJobsOnAdminDocument, options);
  const descriptionQuery = useQuery(GetProductDescriptionJobsOnAdminDocument, options);
  const translation = summarize(translationQuery.data?.translationJobPage, translationQuery);
  const description = summarize(descriptionQuery.data?.productDescriptionJobPage, descriptionQuery);

  return (
    <section aria-labelledby="failed-jobs-heading" className="rounded-xl border border-border bg-background">
      <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
        <h2 id="failed-jobs-heading" className="text-base font-semibold text-foreground">
          실패한 LLM 작업
        </h2>
        <Link
          href="/llm-jobs"
          className="inline-flex items-center gap-0.5 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          작업 목록
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <ul className="divide-y divide-border">
        <Row label="영문 번역" state={translation} />
        <Row label="AI 소개 작성" state={description} />
      </ul>
    </section>
  );
}
