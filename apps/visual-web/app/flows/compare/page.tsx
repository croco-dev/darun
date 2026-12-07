import { VisualFlowOnDetailDocument, VisualFlowsOnExplorerDocument } from '@darun/provider-graphql';
import { Link } from '@darun/utils-router';
import { VISUAL_FLOWS_PAGE_SIZE } from '../../../features/flows/explorerDocuments';
import { VISUAL_FLOW_TYPE_LABELS, VISUAL_PLATFORM_LABELS } from '../../../features/flows/flowClassifications';
import { flowComparisonHref } from '../../../features/flows/flowComparisonHref';
import { FlowComparisonPanel } from '../../../features/flows/FlowComparisonPanel';
import type { InitialFlowDetail } from '../../../features/flows/useFlowDetail';
import { container } from '../../serverContainer';
import { VisualLayout } from '../../VisualLayout';

type Props = {
  searchParams: Promise<{ left?: string | string[]; right?: string | string[]; after?: string | string[] }>;
};

export const metadata = {
  title: 'UX 플로 비교 — 다른 Visual',
  robots: { index: false, follow: true },
};

async function getPublicFlow(id: string | string[] | undefined) {
  if (typeof id !== 'string' || !id) return null;
  const { data } = await container.serverApolloClient.query({
    query: VisualFlowOnDetailDocument,
    variables: { id },
    fetchPolicy: 'no-cache',
    context: { fetchOptions: { cache: 'no-store' } },
  });
  return data?.visualFlow ?? null;
}

async function FlowChoices({ flow, after }: { flow: InitialFlowDetail; after?: string }) {
  const { data } = await container.serverApolloClient.query({
    query: VisualFlowsOnExplorerDocument,
    variables: { flowType: flow.flowType, first: VISUAL_FLOWS_PAGE_SIZE, after },
    fetchPolicy: 'no-cache',
    context: { fetchOptions: { cache: 'no-store' } },
  });
  if (!data) throw new Error('공개 플로 목록을 불러오지 못했습니다.');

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

export default async function FlowComparisonPage({ searchParams }: Props) {
  const { left, right, after } = await searchParams;
  const [primary, selected] = await Promise.all([getPublicFlow(left), getPublicFlow(right)]);
  const incompatible =
    primary && selected && (primary.flowType !== selected.flowType || primary.product.id === selected.product.id);
  const comparison = incompatible ? null : selected;

  return (
    <VisualLayout>
      <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-5 md:px-8 md:py-8">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold tracking-tight text-dark-900">UX 플로 비교</h1>
          <Link href="/flows" className="inline-flex min-h-11 items-center text-sm text-dark-700 underline">
            플로 탐색
          </Link>
        </header>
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
            <p className="rounded-xl border border-dark-150 p-4 text-sm text-dark-600">
              {left ? '기준 플로를 볼 수 없습니다.' : '플로 상세에서 비교를 시작해 주세요.'}
            </p>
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
            <div className="rounded-xl border border-dark-150 p-4 text-sm text-dark-600">
              <p>{incompatible ? '같은 유형의 다른 앱 플로를 선택해 주세요.' : '선택한 플로를 볼 수 없습니다.'}</p>
              {primary && (
                <Link
                  href={flowComparisonHref(primary.id)}
                  prefetch={false}
                  className="inline-flex min-h-11 items-center font-medium underline"
                >
                  다른 플로 선택
                </Link>
              )}
            </div>
          ) : (
            primary && <FlowChoices flow={primary} after={typeof after === 'string' ? after : undefined} />
          )}
        </div>
      </div>
    </VisualLayout>
  );
}
