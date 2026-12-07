'use client';

import { skipToken, useQuery } from '@apollo/client/react';
import { VisualFlowOnDetailDocument, VisualFlowsOnExplorerDocument } from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useEffect } from 'react';
import { VISUAL_FLOWS_PAGE_SIZE } from './explorerDocuments';
import { VISUAL_FLOW_TYPE_LABELS, VISUAL_PLATFORM_LABELS } from './flowClassifications';
import { flowComparisonHref } from './flowComparisonHref';
import { FlowComparisonPanel } from './FlowComparisonPanel';
import type { InitialFlowDetail } from './useFlowDetail';

function usePublicFlow(id: string | undefined) {
  const { data, loading, error, refetch } = useQuery(
    VisualFlowOnDetailDocument,
    id ? { variables: { id }, fetchPolicy: 'no-cache' } : skipToken
  );
  // The route caches only IDs. A document restored by the browser also needs a fresh public read.
  useEffect(() => {
    if (!id) return;
    const checkRestoredPage = (event: PageTransitionEvent) => {
      if (event.persisted) void refetch().catch(() => {});
    };
    window.addEventListener('pageshow', checkRestoredPage);
    return () => window.removeEventListener('pageshow', checkRestoredPage);
  }, [id, refetch]);

  return {
    flow: !loading && !error && data?.visualFlow?.id === id ? (data?.visualFlow ?? null) : null,
    loading,
    error,
    retry: () => {
      void refetch().catch(() => {});
    },
  };
}

function FlowChoices({ flow, after }: { flow: InitialFlowDetail; after?: string }) {
  const { data, loading, error, refetch } = useQuery(VisualFlowsOnExplorerDocument, {
    variables: { flowType: flow.flowType, first: VISUAL_FLOWS_PAGE_SIZE, after },
    fetchPolicy: 'no-cache',
  });
  if (loading) return <FlowReadStatus loading label="비교할 플로를 불러오는 중입니다." />;
  if (error || !data) {
    return (
      <FlowReadStatus
        label="비교할 플로를 불러오지 못했습니다."
        retry={
          after
            ? undefined
            : () => {
                void refetch().catch(() => {});
              }
        }
        restartHref={after ? flowComparisonHref(flow.id) : undefined}
      />
    );
  }

  const { edges, pageInfo } = data.visualFlows;
  const candidates = edges.filter(({ node }) => node.product.id !== flow.product.id);
  return (
    <section aria-labelledby="flow-choices-title" className="min-w-0 space-y-4">
      <div>
        <h2 id="flow-choices-title" className="text-lg font-semibold text-dark-900">
          비교할 플로 선택
        </h2>
        <p className="text-sm text-dark-600">다른 앱의 {VISUAL_FLOW_TYPE_LABELS[flow.flowType]} 플로</p>
      </div>
      {candidates.length > 0 ? (
        <ul className="divide-y divide-dark-150 rounded-xl border border-dark-150 bg-white">
          {candidates.map(({ node }) => (
            <li key={node.id}>
              <Link
                href={flowComparisonHref(flow.id, { right: node.id })}
                prefetch={false}
                className="block space-y-1 rounded-lg p-3 [overflow-wrap:anywhere] hover:bg-surface-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
              >
                <p className="text-sm text-dark-600">{node.product.name}</p>
                <p className="font-semibold text-dark-900">{node.title}</p>
                <p className="text-xs text-dark-600">
                  {VISUAL_PLATFORM_LABELS[node.platform]} · {node.stepCount}단계
                </p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-dark-600">이 페이지에 비교할 수 있는 플로가 없습니다.</p>
      )}
      <div className="flex flex-wrap gap-4 text-sm font-medium text-dark-700">
        {after && (
          <Link
            href={flowComparisonHref(flow.id)}
            prefetch={false}
            className="inline-flex min-h-11 items-center underline"
          >
            후보 처음으로
          </Link>
        )}
        {pageInfo.hasNextPage && pageInfo.endCursor && (
          <Link
            href={flowComparisonHref(flow.id, { after: pageInfo.endCursor })}
            prefetch={false}
            className="inline-flex min-h-11 items-center underline"
          >
            다음 후보 보기
          </Link>
        )}
      </div>
    </section>
  );
}

function FlowReadStatus({
  label,
  loading,
  retry,
  restartHref,
  restartLabel = '후보 처음으로',
}: {
  label: string;
  loading?: boolean;
  retry?: () => void;
  restartHref?: string;
  restartLabel?: string;
}) {
  return (
    <div className="rounded-xl border border-dark-150 p-4 text-sm text-dark-600">
      <p role={loading ? 'status' : undefined}>{label}</p>
      {retry && (
        <Button type="button" variant="shadow" color="secondary" size="sm" onClick={retry} className="mt-2 min-h-11">
          다시 시도
        </Button>
      )}
      {restartHref && (
        <Link href={restartHref} prefetch={false} className="inline-flex min-h-11 items-center font-medium underline">
          {restartLabel}
        </Link>
      )}
    </div>
  );
}

export function FlowComparison({ left, right, after }: { left?: string; right?: string; after?: string }) {
  const leftResult = usePublicFlow(left);
  const rightResult = usePublicFlow(right);
  const primary = leftResult.flow;
  const selected = rightResult.flow;
  const incompatible =
    primary && selected && (primary.flowType !== selected.flowType || primary.product.id === selected.product.id);
  const comparison = incompatible || leftResult.loading ? null : selected;

  return (
    <div className="grid items-start gap-4 md:grid-cols-2 md:gap-6">
      {primary ? (
        <FlowComparisonPanel
          key={primary.id}
          id={primary.id}
          title={primary.title}
          steps={primary.steps}
          appName={primary.product.name}
        />
      ) : (
        <FlowReadStatus
          loading={leftResult.loading}
          label={
            leftResult.loading
              ? '기준 플로를 불러오는 중입니다.'
              : leftResult.error
                ? '기준 플로를 불러오지 못했습니다.'
                : left
                  ? '기준 플로를 볼 수 없습니다.'
                  : '플로 상세에서 비교를 시작해 주세요.'
          }
          retry={leftResult.error ? leftResult.retry : undefined}
        />
      )}

      {comparison ? (
        <FlowComparisonPanel
          key={comparison.id}
          id={comparison.id}
          title={comparison.title}
          steps={comparison.steps}
          appName={comparison.product.name}
        />
      ) : right !== undefined ? (
        rightResult.loading || leftResult.loading ? (
          <FlowReadStatus loading label="선택한 플로를 불러오는 중입니다." />
        ) : (
          <FlowReadStatus
            label={
              rightResult.error
                ? '선택한 플로를 불러오지 못했습니다.'
                : incompatible
                  ? '같은 유형의 다른 앱 플로를 선택해 주세요.'
                  : '선택한 플로를 볼 수 없습니다.'
            }
            retry={rightResult.error ? rightResult.retry : undefined}
            restartHref={primary && !rightResult.error ? flowComparisonHref(primary.id) : undefined}
            restartLabel="다른 플로 선택"
          />
        )
      ) : (
        primary && <FlowChoices flow={primary} after={after} />
      )}
    </div>
  );
}
