import { gql } from '@apollo/client';
import { skipToken, useMutation, useQuery } from '@apollo/client/react';
import { PRODUCT_RESEARCH_SUPPLEMENT_QUESTION_LIMIT } from '@darun/products-domain/research';
import { AdminConfirmDialog, AdminField, AdminTextarea } from '@darun/ui-admin';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ResearchSourceLink } from './ResearchFieldEvidence';
import { newRequestId } from './researchWorkspaceState';

const SUPPLEMENTS = gql`
  query ProductResearchSupplementsWorkspace($parentJobId: ID!) {
    productResearchSupplements(parentJobId: $parentJobId) {
      parentJobId
      jobs {
        id
        question
        status
        accepted
        answer
        unresolvedReason
        errorMessage
        sources {
          id
          title
          url
          hostname
          snippet
          extraSnippets
        }
        anchors {
          sourceId
          excerpt
        }
      }
    }
  }
`;

const REQUEST_SUPPLEMENT = gql`
  mutation RequestProductResearchSupplementWorkspace($input: RequestProductResearchSupplementInput!) {
    requestProductResearchSupplement(input: $input) {
      id
    }
  }
`;

const SET_ACCEPTANCE = gql`
  mutation SetProductResearchSupplementAcceptanceWorkspace($parentJobId: ID!, $id: ID!, $accepted: Boolean!) {
    setProductResearchSupplementAcceptance(parentJobId: $parentJobId, id: $id, accepted: $accepted) {
      id
    }
  }
`;

type Supplement = {
  id: string;
  question: string;
  status: string;
  accepted: boolean;
  answer: string | null;
  unresolvedReason: string | null;
  errorMessage: string | null;
  sources: Array<{
    id: string;
    title: string;
    url: string;
    hostname: string;
    snippet: string;
    extraSnippets: string[];
  }>;
  anchors: Array<{ sourceId: string; excerpt: string }>;
};

export function useProductResearchSupplements(parentJobId: string | null) {
  const query = useQuery<
    { productResearchSupplements: { parentJobId: string; jobs: Supplement[] } },
    { parentJobId: string }
  >(
    SUPPLEMENTS,
    // Research source IDs are local to each job, including the original draft.
    parentJobId ? { variables: { parentJobId }, fetchPolicy: 'no-cache' } : skipToken
  );
  const workspace = query.data?.productResearchSupplements;
  const isCurrent = workspace?.parentJobId === parentJobId;
  const records = isCurrent ? workspace.jobs : [];
  const hasActive = records.some(record => record.status === 'pending' || record.status === 'in_progress');
  const { startPolling, stopPolling } = query;
  useEffect(() => {
    if (!hasActive) return;
    startPolling(4000);
    return stopPolling;
  }, [hasActive, parentJobId, startPolling, stopPolling]);
  return {
    records,
    ready: parentJobId === null || isCurrent,
    error: query.error,
    loading: query.loading,
    refresh: query.refetch,
  };
}

const actionClass = 'self-start rounded border border-dark-200 px-3 py-1.5 font-medium disabled:opacity-50';

export function ProductResearchSupplements({
  parentJobId,
  supplements,
  question,
  onQuestionChange,
  onQuestionSending,
  onQuestionSent,
  disabled,
  onAcceptance,
}: {
  parentJobId: string;
  question: string;
  onQuestionChange: (question: string) => void;
  onQuestionSending: (question: string) => void;
  onQuestionSent: (parentJobId: string, question: string) => void;
  supplements: ReturnType<typeof useProductResearchSupplements>;
  disabled: boolean;
  onAcceptance: (parentJobId: string, working: boolean) => void;
}) {
  const [replacement, setReplacement] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRequest = useRef<{ requestId: string; question: string; knownIds?: string[] } | null>(null);
  const busy = useRef(false);
  const [request] = useMutation(REQUEST_SUPPLEMENT);
  const [setAcceptance] = useMutation(SET_ACCEPTANCE);
  const trimmedQuestion = question.trim();
  const questionTooLong = Array.from(trimmedQuestion).length > PRODUCT_RESEARCH_SUPPLEMENT_QUESTION_LIMIT;

  async function update(action?: () => Promise<unknown>, accepting = false) {
    if (busy.current || disabled) return;
    busy.current = true;
    if (accepting) onAcceptance(parentJobId, true);
    setWorking(true);
    setError(null);
    try {
      await action?.();
      await supplements.refresh();
    } catch {
      setError('보충 조사를 갱신하지 못했습니다. 새로고침하거나 다시 시도해 주세요.');
    } finally {
      busy.current = false;
      if (accepting) onAcceptance(parentJobId, false);
      setWorking(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!trimmedQuestion || questionTooLong) return;
    await update(async () => {
      const previous = pendingRequest.current;
      const recordIds = supplements.records.filter(item => item.question === trimmedQuestion).map(item => item.id);
      // 응답을 받지 못했어도 그 뒤에 같은 질문의 조사가 생겼으면 접수된 요청이라, 같은 키로는 그 조사만 돌려받는다.
      const received = previous?.knownIds && recordIds.some(id => !previous.knownIds?.includes(id));
      const pending =
        previous?.question === trimmedQuestion && !received
          ? previous
          : {
              question: trimmedQuestion,
              requestId: newRequestId(),
              knownIds: supplements.ready ? recordIds : undefined,
            };
      pendingRequest.current = pending;
      onQuestionSending(trimmedQuestion);
      await request({
        variables: { input: { parentJobId, question: trimmedQuestion, requestId: pending.requestId } },
      });
      pendingRequest.current = null;
      onQuestionSent(parentJobId, trimmedQuestion);
    });
  }

  function reuseQuestion(failedQuestion: string) {
    if (trimmedQuestion && trimmedQuestion !== failedQuestion) setReplacement(failedQuestion);
    else onQuestionChange(failedQuestion);
  }

  return (
    <section aria-label="보충 조사" className="flex flex-col gap-3 rounded-lg border border-dark-200 p-3 text-sm">
      <h3 className="font-semibold">보충 조사</h3>
      <p>기존 초안을 유지한 채 확인할 질문을 하나씩 조사합니다.</p>
      {supplements.records.some(item => item.accepted) && (
        <p>채택한 근거는 서비스 등록 뒤 AI 소개에 사용할 자료를 고를 때 표시됩니다.</p>
      )}
      <form onSubmit={submit} className="flex flex-col gap-2">
        <AdminField
          label="보충 질문"
          error={
            questionTooLong ? `질문은 ${PRODUCT_RESEARCH_SUPPLEMENT_QUESTION_LIMIT}자 이내로 입력해 주세요.` : undefined
          }
        >
          <AdminTextarea
            name="supplement-question"
            value={question}
            onChange={event => onQuestionChange(event.target.value)}
            rows={2}
            disabled={working || disabled}
          />
        </AdminField>
        <button
          type="submit"
          className={actionClass}
          disabled={!trimmedQuestion || questionTooLong || working || disabled}
        >
          보충 조사 요청
        </button>
      </form>
      {(error || supplements.error) && <p role="alert">{error ?? '보충 조사 목록을 불러오지 못했습니다.'}</p>}
      <button type="button" className={actionClass} disabled={working || disabled} onClick={() => void update()}>
        보충 조사 새로고침
      </button>
      {supplements.loading && !supplements.records.length && <p role="status">보충 조사를 불러오는 중입니다.</p>}
      {supplements.records.map(item => (
        <details key={item.id} className="min-w-0 rounded-lg border border-dark-200 p-3 [overflow-wrap:anywhere]">
          <summary className="cursor-pointer font-medium">
            {item.question} {item.accepted && <span>· 채택함</span>}
          </summary>
          <div className="mt-2 flex flex-col gap-2">
            {item.answer && <p className="whitespace-pre-wrap">{item.answer}</p>}
            {item.unresolvedReason && <p role="status">미확인 · {item.unresolvedReason}</p>}
            {(item.status === 'pending' || item.status === 'in_progress') && <p role="status">조사 중입니다.</p>}
            {item.status === 'failed' && (
              <>
                <p role="status">{item.errorMessage ?? '보충 조사에 실패했습니다.'}</p>
                <button
                  type="button"
                  className={actionClass}
                  disabled={working || disabled}
                  onClick={() => reuseQuestion(item.question)}
                >
                  질문 다시 입력
                </button>
              </>
            )}
            {item.sources.length > 0 && (
              <ul className="flex flex-col gap-2">
                {item.sources.map(source => {
                  const excerpts = [source.snippet, ...source.extraSnippets].filter(Boolean);
                  const cited = new Set(
                    item.anchors.filter(anchor => anchor.sourceId === source.id).map(anchor => anchor.excerpt)
                  );
                  return (
                    <li key={source.id} className="rounded bg-surface-100 p-2">
                      <ResearchSourceLink source={source} />
                      <p>{source.hostname} · 검색 발췌</p>
                      {excerpts.map(excerpt => (
                        <blockquote
                          key={excerpt}
                          className={
                            cited.has(excerpt.replace(/\s+/g, ' ').trim())
                              ? 'mt-1 border-l-2 border-dark-300 pl-2'
                              : undefined
                          }
                        >
                          {excerpt}
                        </blockquote>
                      ))}
                    </li>
                  );
                })}
              </ul>
            )}
            {item.status === 'completed' && item.answer && (
              <button
                type="button"
                className={actionClass}
                disabled={working || disabled}
                aria-pressed={item.accepted}
                onClick={() =>
                  void update(
                    () =>
                      setAcceptance({
                        variables: { parentJobId, id: item.id, accepted: !item.accepted },
                      }),
                    true
                  )
                }
              >
                {item.accepted ? '근거 채택 해제' : '소개 근거로 채택'}
              </button>
            )}
          </div>
        </details>
      ))}
      <AdminConfirmDialog
        opened={replacement !== null}
        title="쓰던 질문을 바꿀까요?"
        confirmLabel="질문 바꾸기"
        cancelLabel="계속 수정"
        onConfirm={() => {
          if (replacement !== null) onQuestionChange(replacement);
          setReplacement(null);
        }}
        onCancel={() => setReplacement(null)}
      >
        <p>입력란에 쓰던 질문이 사라지고 실패한 조사의 질문으로 바뀝니다.</p>
      </AdminConfirmDialog>
    </section>
  );
}
