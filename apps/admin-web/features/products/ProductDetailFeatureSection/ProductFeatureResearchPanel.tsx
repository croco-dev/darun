'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import { TempProductBySlugOnProductFeatureTableDocument } from '@darun/provider-graphql';
import { Button, ChevronRight } from '@darun/ui';
import { AdminField, AdminInput, AdminSectionBody, AdminSelect, useDiscardConfirmation } from '@darun/ui-admin';
import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { useRefreshTranslationFreshness } from '../../llm-jobs/useRefreshTranslationFreshness';
import { refreshProductContentReviewQueries } from '../productContentReviewRefreshLink';
import {
  HeldResearchFeatures,
  type HeldResearchFeature,
  ResearchFeatureAvailability,
  ResearchFeatureConditions,
  ResearchFieldEvidence,
  type ResearchFeatureAvailabilityEvidence,
  ResearchSourceList,
  type ResearchEvidence,
  type ResearchSource,
} from '../ProductResearchSection/ResearchFieldEvidence';
import { describeResearchOmissions } from '../ProductResearchSection/researchOmissions';
import { expectsFeatureConditions } from '../ProductResearchSection/researchWorkspaceState';
import { AdoptedFeatureEvidenceComparison } from './AdoptedFeatureEvidenceComparison';
import { hasSameFeatureName, suggestFeatureMatches, type FeatureText } from './suggestFeatureMatches';

const WORKSPACE = gql`
  query AdminProductFeatureResearchWorkspace($slug: String!, $jobId: ID) {
    adminProductFeatureResearch(slug: $slug, jobId: $jobId) {
      productId
      revision
      canApply
      features {
        id
        name
        summary
      }
      job {
        id
        status
        officialUrl
        errorCode
        errorMessage
        result {
          promptVersion
          warnings
          features {
            name
            summary
            availability {
              stage
              anchor {
                sourceId
                excerpt
              }
              historicalAnchors {
                sourceId
                excerpt
              }
            }
            evidenceType
            anchors {
              sourceId
              excerpt
              productScope
            }
            scopeAnchors {
              sourceId
              excerpt
              productScope
            }
          }
          heldFeatures {
            name
            evidenceType
            anchors {
              sourceId
              excerpt
              productScope
            }
            scopeAnchors {
              sourceId
              excerpt
              productScope
            }
            availability {
              stage
              anchor {
                sourceId
                excerpt
              }
            }
          }
          sources {
            id
            title
            url
            hostname
            relationToInput
          }
        }
      }
      latestApplied {
        jobId
        changes {
          featureId
          before {
            name
            summary
          }
          after {
            name
            summary
          }
          anchors {
            sourceId
            excerpt
          }
        }
        sources {
          id
          title
          url
          hostname
          relationToInput
        }
      }
    }
  }
`;

const START = gql`
  mutation RequestAdminProductFeatureResearch($input: RequestProductFeatureResearchInput!) {
    requestProductFeatureResearch(input: $input) {
      id
    }
  }
`;

const APPLY = gql`
  mutation ApplyAdminProductFeatureResearch($input: ApplyProductFeatureResearchInput!) {
    applyProductFeatureResearch(input: $input) {
      jobId
      changes {
        featureId
      }
    }
  }
`;

type Applied = {
  jobId: string;
  changes: {
    featureId: string;
    before: FeatureText | null;
    after: FeatureText;
    anchors: NonNullable<ResearchEvidence['anchors']>;
  }[];
  sources: ResearchSource[];
};
type Workspace = {
  productId: string;
  revision: string;
  canApply: boolean;
  features: (FeatureText & { id: string })[];
  job: {
    id: string;
    status: string;
    officialUrl: string;
    errorCode?: string | null;
    errorMessage?: string | null;
    result: {
      promptVersion?: string;
      warnings?: string[] | null;
      features: (FeatureText &
        ResearchEvidence & {
          availability?: ResearchFeatureAvailabilityEvidence | null;
          scopeAnchors?: ResearchEvidence['anchors'] | null;
        })[];
      heldFeatures?: HeldResearchFeature[] | null;
      sources: ResearchSource[];
    } | null;
  } | null;
  latestApplied: Applied | null;
};
type ApplyVariables = {
  input: {
    productId: string;
    jobId: string;
    expectedRevision: string;
    selections: { proposal: number; featureId: string | null }[];
  };
};

type ProposalChoice = { target: string; conditionsReviewed?: boolean; distinctFromSameName?: boolean };

function buildSources(sources: ResearchSource[], prefix: string) {
  return new Map(sources.map((source, index) => [source.id, { ...source, targetId: `${prefix}-${index}` }]));
}

const settingFailures = new Set([
  'SEARCH_NOT_CONFIGURED',
  'LLM_AUTHENTICATION_FAILED',
  'LLM_INVALID_REQUEST',
  'LLM_RESPONSE_INCOMPLETE',
  'LLM_RESPONSE_REFUSED',
  'LLM_STRUCTURED_OUTPUT_UNSUPPORTED',
]);
const addressFailures = new Set(['INVALID_URL', 'NO_USABLE_SOURCES']);

function describeResearchFailure({ errorCode, errorMessage }: NonNullable<Workspace['job']>) {
  const checkAddress = '공식 주소를 확인한 뒤 다시 요청할 수 있습니다.';
  if (!errorMessage) return `조사를 완료하지 못했습니다. ${checkAddress}`;
  if (errorCode && addressFailures.has(errorCode)) return `${errorMessage} ${checkAddress}`;
  if (errorCode && settingFailures.has(errorCode))
    return `${errorMessage} LLM 설정을 확인한 뒤 다시 요청할 수 있습니다.`;
  return `${errorMessage} 같은 주소로 다시 요청할 수 있습니다.`;
}

function mutationError(error: unknown, fallback: string) {
  if (CombinedGraphQLErrors.is(error)) {
    const domain = error.errors.find(item => {
      const code = item.extensions?.code;
      return (
        code === 'product/feature-research-changed' ||
        code === 'product/invalid-args' ||
        code === 'IDEMPOTENCY_KEY_CONFLICT' ||
        code === 'BAD_USER_INPUT'
      );
    });
    if (domain) return domain.message;
  }
  return fallback;
}

function AppliedEvidence({ applied }: { applied: Applied }) {
  const baseId = useId();
  const sources = buildSources(applied.sources, `${baseId}-source`);
  const fields = applied.changes.map((change, index) => ({
    targetId: `${baseId}-change-${index}`,
    label: change.after.name,
    evidence: { anchors: change.anchors },
  }));
  return (
    <section aria-label="최근 반영 내역" className="grid gap-3">
      <h3 className="font-semibold">최근 반영 내역</h3>
      {applied.changes.map((change, index) => (
        <ResearchFieldEvidence key={change.featureId} field={fields[index]!} sources={sources}>
          {change.before && (
            <p className="break-words">
              이전 · {change.before.name} · {change.before.summary}
            </p>
          )}
          <p className="break-words">
            {change.before ? '반영 후' : '새 기능'} · {change.after.name} · {change.after.summary}
          </p>
        </ResearchFieldEvidence>
      ))}
      <ResearchSourceList sources={sources} fields={fields} />
    </section>
  );
}

function FeatureComparison({
  slug,
  job,
  features,
  canApply,
  busy,
  hasSelections,
  onApply,
}: {
  slug: string;
  job: NonNullable<Workspace['job']>;
  features: Workspace['features'];
  canApply: boolean;
  busy: boolean;
  hasSelections: Ref<() => boolean>;
  onApply: (selections: ApplyVariables['input']['selections']) => void;
}) {
  const baseId = useId();
  const [choices, setChoices] = useState<Record<number, ProposalChoice>>({});
  const suggestions = job.result?.features ?? [];
  const fields = suggestions.map((feature, index) => ({
    label: feature.name,
    targetId: `${baseId}-proposal-${index}`,
    evidence: feature,
  }));
  const sources = buildSources(job.result?.sources ?? [], `${baseId}-source`);
  const selections = suggestions.flatMap((_, proposal) => {
    const target = choices[proposal]?.target;
    return target ? [{ proposal, featureId: target === 'add' ? null : target }] : [];
  });
  useImperativeHandle(hasSelections, () => () => canApply && selections.length > 0);
  const changedIds = selections.flatMap(({ featureId }) => (featureId ? [featureId] : []));
  const duplicate = new Set(changedIds).size !== changedIds.length;
  const conditionsUnavailable =
    expectsFeatureConditions(job.result?.promptVersion) &&
    selections.some(({ proposal }) => suggestions[proposal]?.scopeAnchors == null);
  const hasUnreviewedConditions = selections.some(
    ({ proposal }) => suggestions[proposal]?.scopeAnchors?.length && !choices[proposal]?.conditionsReviewed
  );
  const sameNameFeatures = (proposal: number) =>
    choices[proposal]?.target === 'add'
      ? features.filter(feature => hasSameFeatureName(feature.name, suggestions[proposal]!.name))
      : [];
  const hasUnconfirmedSameName = selections.some(
    ({ proposal }) => sameNameFeatures(proposal).length > 0 && !choices[proposal]?.distinctFromSameName
  );
  const ready =
    selections.length > 0 &&
    !duplicate &&
    !conditionsUnavailable &&
    !hasUnreviewedConditions &&
    !hasUnconfirmedSameName;
  if (!suggestions.length) return <p>비교할 기능 제안이 없습니다.</p>;

  return (
    <form
      aria-label="기능 제안 비교"
      className="grid gap-4"
      onSubmit={event => {
        event.preventDefault();
        if (canApply && !busy && ready) onApply(selections);
      }}
    >
      {suggestions.map((feature, index) => {
        const choice = choices[index];
        const current = features.find(item => item.id === choice?.target);
        const candidates = suggestFeatureMatches(feature, features);
        const candidateHeadingId = `${baseId}-candidates-${index}`;
        const conditionsId = `${baseId}-conditions-${index}`;
        const sameNames = sameNameFeatures(index);
        const sameNameId = `${baseId}-same-name-${index}`;
        const choose = (target: string) =>
          setChoices(previous => ({
            ...previous,
            [index]: { ...previous[index], target, distinctFromSameName: undefined },
          }));
        return (
          <fieldset key={index} className="min-w-0 space-y-3 rounded-lg border border-dark-200 px-3 pb-3">
            <legend className="max-w-full break-words px-1 font-semibold">{feature.name}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 break-words">
                <p className="text-sm font-medium">현재 기능</p>
                <p className="text-sm text-dark-700">
                  {current ? `${current.name} · ${current.summary ?? '요약 없음'}` : '비교할 기존 기능을 선택하세요.'}
                </p>
              </div>
              <div className="min-w-0 break-words">
                <p className="text-sm font-medium">조사 제안</p>
                <p className="text-sm text-dark-700">{feature.summary}</p>
              </div>
            </div>
            <ResearchFeatureAvailability availability={feature.availability} sources={sources} />
            <ResearchFeatureConditions id={conditionsId} anchors={feature.scopeAnchors ?? []} sources={sources}>
              {canApply && choice?.target && (
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 shrink-0"
                    checked={choice.conditionsReviewed === true}
                    disabled={busy}
                    onChange={event => {
                      const conditionsReviewed = event.currentTarget.checked;
                      setChoices(previous => ({ ...previous, [index]: { ...choice, conditionsReviewed } }));
                    }}
                    aria-describedby={conditionsId}
                  />
                  <span>{`${feature.name}의 요금제·플랫폼 조건을 확인했습니다`}</span>
                </label>
              )}
            </ResearchFeatureConditions>
            <ResearchFieldEvidence field={fields[index]!} sources={sources}>
              {null}
            </ResearchFieldEvidence>
            {candidates.length > 0 && (
              <div className="grid gap-2 text-sm">
                <p id={candidateHeadingId} className="font-medium">
                  비교할 기존 기능 후보
                </p>
                <ul aria-labelledby={candidateHeadingId} className="grid gap-2">
                  {candidates.map(({ feature: candidate, sameName, nameMatches, summaryMatches }, candidateIndex) => {
                    const summaryId = `${candidateHeadingId}-${candidateIndex}-summary`;
                    return (
                      <li
                        key={candidate.id}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-dark-200 p-2 [overflow-wrap:anywhere]"
                      >
                        <div className="min-w-0 flex-1 basis-64">
                          <p className="font-medium">{candidate.name}</p>
                          <p id={summaryId} className="text-dark-700">
                            {candidate.summary ?? '요약 없음'}
                          </p>
                          {sameName ? (
                            <p className="text-xs text-dark-700">이름이 같습니다.</p>
                          ) : (
                            nameMatches.length > 0 && (
                              <p className="text-xs text-dark-700">
                                이름에 공통으로 쓰인 말 · {nameMatches.join(', ')}
                              </p>
                            )
                          )}
                          {summaryMatches.length > 0 && (
                            <p className="text-xs text-dark-700">
                              요약에 공통으로 쓰인 말 · {summaryMatches.join(', ')}
                            </p>
                          )}
                        </div>
                        <Button
                          type="button"
                          variant="base"
                          color="secondary"
                          size="sm"
                          aria-label={`${candidate.name} 수정 대상으로 선택`}
                          aria-describedby={summaryId}
                          aria-pressed={current?.id === candidate.id}
                          disabled={!canApply || busy}
                          onClick={() => choose(candidate.id)}
                        >
                          수정 대상으로 선택
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <AdminField label="반영 방법">
              <AdminSelect
                aria-label={`${feature.name} 반영 방법`}
                value={choice?.target ?? ''}
                disabled={!canApply || busy}
                onChange={event => choose(event.target.value)}
              >
                <option value="">기존 정보 유지</option>
                <option value="add">새 기능으로 추가</option>
                {features.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.name} 수정
                  </option>
                ))}
              </AdminSelect>
            </AdminField>
            {choice && sameNames.length > 0 && (
              <div className="grid gap-2 rounded-md bg-white p-3 text-sm [overflow-wrap:anywhere]">
                <p id={sameNameId} className="font-medium">
                  이름이 같은 기능이 이미 있습니다.
                </p>
                <ul aria-labelledby={sameNameId} className="grid gap-2">
                  {sameNames.map(item => (
                    <li key={item.id}>
                      <p className="font-medium">{item.name}</p>
                      <p className="text-dark-700">{item.summary ?? '요약 없음'}</p>
                    </li>
                  ))}
                </ul>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 shrink-0"
                    checked={choice.distinctFromSameName === true}
                    disabled={!canApply || busy}
                    onChange={event => {
                      const distinctFromSameName = event.currentTarget.checked;
                      setChoices(previous => ({ ...previous, [index]: { ...choice, distinctFromSameName } }));
                    }}
                    aria-describedby={sameNameId}
                  />
                  <span>위 기능과 다른 기능이라 새로 추가합니다</span>
                </label>
              </div>
            )}
            {current && (
              <AdoptedFeatureEvidenceComparison
                key={current.id}
                slug={slug}
                jobId={job.id}
                featureId={current.id}
                proposal={feature}
                sources={sources}
              />
            )}
          </fieldset>
        );
      })}
      <ResearchSourceList sources={sources} fields={fields} />
      {duplicate && (
        <p role="alert" className="text-sm text-warning">
          기존 기능 하나에는 제안 하나만 반영할 수 있습니다.
        </p>
      )}
      {conditionsUnavailable && (
        <p role="alert" className="text-sm text-warning">
          기능 조건을 아직 불러올 수 없습니다. 페이지를 새로고침해 주세요.
        </p>
      )}
      {hasUnreviewedConditions && (
        <p role="status" className="text-sm text-dark-700">
          반영할 기능의 요금제·플랫폼 조건을 확인해 주세요.
        </p>
      )}
      {hasUnconfirmedSameName && (
        <p role="status" className="text-sm text-dark-700">
          새로 추가할 기능이 이름이 같은 기능과 다른지 확인해 주세요.
        </p>
      )}
      {canApply && (
        <div>
          <Button type="submit" variant="contained" color="primary" size="sm" disabled={busy || !ready}>
            {busy ? '반영 중' : `선택한 기능 ${selections.length}개 반영`}
          </Button>
        </div>
      )}
    </form>
  );
}

export function ProductFeatureResearchPanel({ slug }: { slug: string }) {
  const client = useApolloClient();
  const refreshTranslation = useRefreshTranslationFreshness();
  const [jobId, setJobId] = useState<string>();
  const [url, setUrl] = useState<string>();
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'success'; text: string }>();
  const hasSelections = useRef<() => boolean>(null);
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(() => hasSelections.current?.() ?? false, {
    title: '고른 내용을 버리고 다시 조사할까요?',
    message: '아직 반영하지 않은 선택이 있습니다. 새 조사가 시작되면 고른 내용이 사라집니다.',
  });
  const pendingRequest = useRef<{ url: string; id: string } | null>(null);
  const pendingApplication = useRef<{ jobId: string; productId: string; conflict?: string } | null>(null);
  const { data, error, loading, refetch, startPolling, stopPolling } = useQuery<
    { adminProductFeatureResearch: Workspace | null },
    { slug: string; jobId?: string }
  >(WORKSPACE, { variables: { slug, jobId }, fetchPolicy: 'no-cache' });
  const [start, startState] = useMutation<
    { requestProductFeatureResearch: { id: string } },
    { input: { productId: string; requestId: string; officialUrl: string } }
  >(START);
  const [applying, setApplying] = useState(false);
  const [apply] = useMutation<
    { applyProductFeatureResearch: { jobId: string; changes: { featureId: string }[] } },
    ApplyVariables
  >(APPLY);
  const workspace = data?.adminProductFeatureResearch;
  const job = workspace?.job;
  const omissions = describeResearchOmissions(job?.result?.warnings, 'FEATURE');
  const comparing = job?.status === 'pending' || job?.status === 'in_progress';
  const [savedJob, setSavedJob] = useState<string>();
  const applied = Boolean(job && (workspace?.latestApplied?.jobId === job.id || savedJob === job.id));

  useEffect(() => {
    if (!comparing) return;
    startPolling(2_000);
    return stopPolling;
  }, [comparing, startPolling, stopPolling]);

  async function startResearch(productId: string, trimmed: string) {
    const current = pendingRequest.current;
    const requestId = current?.url === trimmed ? current.id : crypto.randomUUID();
    pendingRequest.current = { url: trimmed, id: requestId };
    setFeedback(undefined);
    try {
      const result = await start({ variables: { input: { productId, requestId, officialUrl: trimmed } } });
      if (!result.data) throw new Error('Missing research job');
      pendingRequest.current = null;
      pendingApplication.current = null;
      setJobId(result.data.requestProductFeatureResearch.id);
      setUrl(undefined);
    } catch (cause) {
      setFeedback({
        kind: 'error',
        text: mutationError(cause, '조사를 요청하지 못했습니다. 같은 주소로 다시 요청할 수 있습니다.'),
      });
    }
  }

  function refreshAppliedFeatures(productId: string, changes: { featureId: string }[]) {
    void client.refetchQueries({ include: [TempProductBySlugOnProductFeatureTableDocument] }).catch(() => undefined);
    refreshTranslation({ productId });
    for (const { featureId } of changes) {
      refreshTranslation({ productSlug: slug, featureId });
    }
  }

  async function reloadWorkspace() {
    const pending = pendingApplication.current;
    const refreshed = await refetch().catch(() => undefined);
    const saved = refreshed?.data?.adminProductFeatureResearch?.latestApplied;
    if (!pending || pending !== pendingApplication.current || saved?.jobId !== pending.jobId) return false;

    pendingApplication.current = null;
    refreshAppliedFeatures(pending.productId, saved.changes);
    refreshProductContentReviewQueries(client, true);
    setFeedback(
      pending.conflict
        ? { kind: 'error', text: pending.conflict }
        : { kind: 'success', text: '이 조사에서 저장된 반영 내역을 불러왔습니다.' }
    );
    return true;
  }

  async function applySelections(selections: ApplyVariables['input']['selections']) {
    if (!workspace || !job || !workspace.canApply || applied || applying) return;
    setFeedback(undefined);
    setApplying(true);
    try {
      const result = await apply({
        variables: {
          input: {
            productId: workspace.productId,
            jobId: job.id,
            expectedRevision: workspace.revision,
            selections,
          },
        },
      });
      if (!result.data) throw new Error('Missing applied research');
      pendingApplication.current = null;
      const saved = result.data.applyProductFeatureResearch;
      setSavedJob(saved.jobId);
      setFeedback({ kind: 'success', text: '선택한 기능과 근거를 반영했습니다.' });
      refreshAppliedFeatures(workspace.productId, saved.changes);
      void refetch().catch(() => undefined);
    } catch (cause) {
      const fallback = '기능 반영 결과를 확인하지 못했습니다. 선택을 유지한 채 다시 시도할 수 있습니다.';
      const text = mutationError(cause, fallback);
      const conflict =
        CombinedGraphQLErrors.is(cause) &&
        cause.errors.some(error => error.extensions?.code === 'IDEMPOTENCY_KEY_CONFLICT');
      pendingApplication.current = {
        jobId: job.id,
        productId: workspace.productId,
        conflict: conflict ? text : undefined,
      };
      if (!(await reloadWorkspace())) setFeedback({ kind: 'error', text });
    } finally {
      setApplying(false);
    }
  }

  const staleMessage = '조사 중 서비스 정보가 바뀌었습니다. 다시 조사해 최신 정보와 비교해 주세요.';
  const officialUrl = url ?? job?.officialUrl ?? '';
  const busy = startState.loading || applying;
  return (
    <AdminSectionBody className="grid gap-5 pt-0">
      {loading && !workspace && <p role="status">조사 내역을 불러오는 중입니다.</p>}
      {error && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            기능 재조사 내역을 불러오지 못했습니다.
          </p>
          <Button
            variant="contained"
            color="secondary"
            type="button"
            size="sm"
            disabled={busy || loading}
            onClick={() => void reloadWorkspace()}
          >
            다시 불러오기
          </Button>
        </div>
      )}
      {workspace && (
        <>
          <details className="group" open={job?.status === 'failed' || undefined}>
            <summary className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md text-sm font-medium text-foreground hover:text-muted-foreground">
              <ChevronRight
                size={16}
                aria-hidden="true"
                className="shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none"
              />
              공식 사이트 주소로 기능 다시 조사하기
            </summary>
            <form
              onSubmit={event => {
                event.preventDefault();
                const trimmed = officialUrl.trim();
                if (trimmed) confirmDiscard(() => void startResearch(workspace.productId, trimmed));
              }}
              className="mt-2 grid max-w-2xl gap-2"
            >
              <AdminField label="확인한 공식 사이트 주소">
                <AdminInput type="url" required value={officialUrl} onChange={event => setUrl(event.target.value)} />
              </AdminField>
              <div>
                <Button
                  type="submit"
                  size="sm"
                  variant="contained"
                  color="primary"
                  disabled={busy || comparing || Boolean(error)}
                >
                  {startState.loading ? '요청 중' : '기능 재조사 요청'}
                </Button>
              </div>
            </form>
          </details>
          {comparing && <p role="status">기능을 조사하고 있습니다.</p>}
          {job?.status === 'failed' && (
            <p role="alert" className="text-sm text-destructive">
              {describeResearchFailure(job)}
            </p>
          )}
          {job?.status === 'completed' && !workspace.canApply && !applied && feedback?.text !== staleMessage && (
            <p role="alert" className="text-sm text-warning">
              {staleMessage}
            </p>
          )}
          {job?.status === 'completed' && !applied && (
            <FeatureComparison
              key={job.id}
              slug={slug}
              job={job}
              features={workspace.features}
              canApply={workspace.canApply && !error}
              busy={busy}
              hasSelections={hasSelections}
              onApply={selections => void applySelections(selections)}
            />
          )}
          {omissions && <p className="text-sm text-warning">{omissions}</p>}
          <HeldResearchFeatures
            features={job?.result?.heldFeatures}
            sources={new Map(job?.result?.sources.map(source => [source.id, source]))}
          />
          {workspace.latestApplied && <AppliedEvidence applied={workspace.latestApplied} />}
        </>
      )}
      {feedback && (
        <p
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`text-sm ${feedback.kind === 'error' ? 'text-destructive' : 'text-success'}`}
        >
          {feedback.text}
        </p>
      )}
      {discardGuard}
    </AdminSectionBody>
  );
}
