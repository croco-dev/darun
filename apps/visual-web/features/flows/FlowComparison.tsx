'use client';

import { skipToken, useQuery } from '@apollo/client/react';
import {
  FlowExplorerResultsFragmentDoc,
  useFragment as readFragment,
  VisualFlowOnDetailDocument,
  VisualFlowsOnExplorerDocument,
} from '@darun/provider-graphql';
import { Button, cn, EmptyState, focusRingClassName } from '@darun/ui';
import { Link, useSearchParams } from '@darun/utils-router';
import { useEffect } from 'react';
import { BrowseScreensButton } from '../explorer/BrowseScreensButton';
import { VISUAL_FLOWS_PAGE_SIZE } from './explorerDocuments';
import { VISUAL_FLOW_TYPE_LABELS, VISUAL_PLATFORM_LABELS } from './flowClassifications';
import { COMPARISON_STEP_KEYS, type ComparisonSide, flowComparisonHref } from './flowComparisonHref';
import { FlowComparisonPanel } from './FlowComparisonPanel';
import { readStepNumber } from './stepSearch';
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

/** Starts over with another flow: the base flow stays on its step and the previous counterpart's step is dropped. */
function useChooseAgainHref(flow: InitialFlowDetail | null) {
  const leftStep = readStepNumber(useSearchParams().get(COMPARISON_STEP_KEYS.left), flow?.steps.length ?? 0);
  return (left: string, options: { right?: string; after?: string } = {}) =>
    flowComparisonHref(left, { ...options, leftStep });
}

function FlowChoices({ flow, after }: Readonly<{ flow: InitialFlowDetail; after?: string }>) {
  const chooseHref = useChooseAgainHref(flow);
  const { data, loading, error, refetch } = useQuery(VisualFlowsOnExplorerDocument, {
    variables: { flowType: flow.flowType, first: VISUAL_FLOWS_PAGE_SIZE, after },
    fetchPolicy: 'no-cache',
  });
  if (loading) return <FlowReadStatus loading label="비교할 플로우를 불러오는 중입니다." />;
  if (error || !data) {
    return (
      <FlowReadStatus
        label="비교할 플로우를 불러오지 못했습니다."
        retry={
          after
            ? undefined
            : () => {
                void refetch().catch(() => {});
              }
        }
        restartHref={after ? chooseHref(flow.id) : undefined}
      />
    );
  }

  const { edges, pageInfo } = readFragment(FlowExplorerResultsFragmentDoc, data.visualFlows);
  const candidates = edges.filter(({ node }) => node.product.id !== flow.product.id);
  return (
    <section aria-labelledby="flow-choices-title" className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="flow-choices-title" className="text-lg font-bold tracking-tight text-foreground">
          비교할 플로우 선택
        </h2>
        <p className="text-sm text-muted-foreground">다른 앱의 {VISUAL_FLOW_TYPE_LABELS[flow.flowType]} 플로우</p>
      </div>
      {candidates.length > 0 ? (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-background">
          {candidates.map(({ node }) => (
            <li key={node.id}>
              <Link
                href={chooseHref(flow.id, { right: node.id })}
                prefetch={false}
                className={cn(
                  'flex flex-col gap-1 rounded-2xl p-3 [overflow-wrap:anywhere] hover:bg-muted',
                  focusRingClassName
                )}
              >
                <span className="text-sm text-muted-foreground">{node.product.name}</span>
                <span className="font-semibold text-foreground">{node.title}</span>
                <span className="text-xs text-muted-foreground">
                  {VISUAL_PLATFORM_LABELS[node.platform]} · {node.stepCount}단계
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          size="inline"
          title="이 페이지에 비교할 수 있는 플로우가 없습니다."
          action={after ? undefined : <BrowseScreensButton />}
        />
      )}
      {(after || (pageInfo.hasNextPage && pageInfo.endCursor)) && (
        <div className="flex flex-wrap gap-2">
          {after && (
            <Button
              as={Link}
              href={chooseHref(flow.id)}
              variant="shadow"
              color="secondary"
              size="sm"
              className="min-h-11"
            >
              후보 처음으로
            </Button>
          )}
          {pageInfo.hasNextPage && pageInfo.endCursor && (
            <Button
              as={Link}
              href={chooseHref(flow.id, { after: pageInfo.endCursor })}
              variant="shadow"
              color="secondary"
              size="sm"
              className="min-h-11"
            >
              다음 후보 보기
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

function FlowReadStatus({
  label,
  loading,
  retry,
  restartHref,
  restartLabel = '후보 처음으로',
}: Readonly<{
  label: string;
  loading?: boolean;
  retry?: () => void;
  restartHref?: string;
  restartLabel?: string;
}>) {
  if (loading) {
    return (
      <output className="block rounded-2xl border border-border p-4 text-sm text-muted-foreground">{label}</output>
    );
  }
  const actions = retry || restartHref;
  return (
    <EmptyState
      size="sm"
      title={label}
      titleAs="p"
      className="rounded-2xl border border-border"
      action={
        actions && (
          <div className="flex flex-wrap justify-center gap-2">
            {retry && (
              <Button type="button" variant="shadow" color="secondary" size="sm" onClick={retry} className="min-h-11">
                다시 시도
              </Button>
            )}
            {restartHref && (
              <Button as={Link} href={restartHref} variant="shadow" color="secondary" size="sm" className="min-h-11">
                {restartLabel}
              </Button>
            )}
          </div>
        )
      }
    />
  );
}

function ReadyFlowPanel({ flow, side }: Readonly<{ flow: InitialFlowDetail; side: ComparisonSide }>) {
  return (
    <FlowComparisonPanel
      key={flow.id}
      side={side}
      id={flow.id}
      title={flow.title}
      steps={flow.steps}
      appName={flow.product.name}
    />
  );
}

function PrimaryFlowPanel({ id, result }: Readonly<{ id?: string; result: ReturnType<typeof usePublicFlow> }>) {
  if (result.loading) return <FlowReadStatus loading label="기준 플로우를 불러오는 중입니다." />;
  if (result.error) return <FlowReadStatus label="기준 플로우를 불러오지 못했습니다." retry={result.retry} />;
  if (result.flow) return <ReadyFlowPanel flow={result.flow} side="left" />;
  return <FlowReadStatus label={id ? '기준 플로우를 볼 수 없습니다.' : '플로우 상세에서 비교를 시작해 주세요.'} />;
}

function SelectedFlowPanel({
  base,
  result,
}: Readonly<{ base: ReturnType<typeof usePublicFlow>; result: ReturnType<typeof usePublicFlow> }>) {
  const chooseHref = useChooseAgainHref(base.flow);
  if (base.loading || result.loading) return <FlowReadStatus loading label="선택한 플로우를 불러오는 중입니다." />;
  if (result.error) return <FlowReadStatus label="선택한 플로우를 불러오지 못했습니다." retry={result.retry} />;

  const primary = base.flow;
  const selected = result.flow;
  const sameTaskAndDifferentApp =
    selected && primary && selected.flowType === primary.flowType && selected.product.id !== primary.product.id;
  if (selected && (!primary || sameTaskAndDifferentApp)) return <ReadyFlowPanel flow={selected} side="right" />;
  return (
    <FlowReadStatus
      label={selected ? '같은 유형의 다른 앱 플로우를 선택해 주세요.' : '선택한 플로우를 볼 수 없습니다.'}
      restartHref={primary ? chooseHref(primary.id) : undefined}
      restartLabel="다른 플로우 선택"
    />
  );
}

export function FlowComparison({ left, right, after }: Readonly<{ left?: string; right?: string; after?: string }>) {
  const primary = usePublicFlow(left);
  const selected = usePublicFlow(right);
  return (
    <div className="grid items-start gap-4 md:grid-cols-2 md:gap-6">
      <PrimaryFlowPanel id={left} result={primary} />
      {right === undefined ? (
        primary.flow && <FlowChoices flow={primary.flow} after={after} />
      ) : (
        <SelectedFlowPanel base={primary} result={selected} />
      )}
    </div>
  );
}
