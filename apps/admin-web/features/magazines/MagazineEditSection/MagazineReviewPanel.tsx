'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation } from '@apollo/client/react';
import { ReviewMagazineOnAdminEditorDocument, type ReviewMagazineOnAdminEditorMutation } from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { useState } from 'react';

gql`
  mutation ReviewMagazineOnAdminEditor($id: ID!, $expectedRevision: Int!) {
    reviewMagazine(id: $id, expectedRevision: $expectedRevision) {
      stale
      suggestions {
        start
        sourceHtml
        replacementHtml
        original
        rationale
        proposed
      }
    }
  }
`;

type Payload = ReviewMagazineOnAdminEditorMutation['reviewMagazine'];
type Suggestion = Payload['suggestions'][number];
type Review =
  | { status: 'idle' | 'pending' | 'failed' | 'outdated' }
  | { status: 'ready'; payload: Payload; epoch: number; draftMatchesSaved: boolean; applied: Suggestion[] };

const CLIENT_TIMEOUT_MS = 25_000;

export function MagazineReviewPanel({
  magazineId,
  revision,
  epoch,
  draftMatchesSaved,
  content,
  disabled,
  onApply,
}: {
  magazineId: string;
  revision: number;
  epoch: number;
  draftMatchesSaved: boolean;
  content: string;
  disabled: boolean;
  onApply: (content: string) => void;
}) {
  const [review, setReview] = useState<Review>({ status: 'idle' });
  const [applyMismatch, setApplyMismatch] = useState(false);
  const [request] = useMutation(ReviewMagazineOnAdminEditorDocument, { fetchPolicy: 'no-cache' });
  const ready = review.status === 'ready' ? review : null;
  const stale = ready && (ready.payload.stale || ready.epoch !== epoch || !ready.draftMatchesSaved || applyMismatch);

  const startReview = async () => {
    if (disabled || !draftMatchesSaved || review.status === 'pending') return;
    setReview({ status: 'pending' });
    setApplyMismatch(false);
    try {
      const { data } = await request({
        variables: { id: magazineId, expectedRevision: revision },
        context: { timeout: CLIENT_TIMEOUT_MS },
      });
      if (!data) throw new Error('Missing review');
      setReview({ status: 'ready', payload: data.reviewMagazine, epoch, draftMatchesSaved, applied: [] });
    } catch (error) {
      setReview({
        status:
          CombinedGraphQLErrors.is(error) &&
          error.errors.some(item => item.extensions?.code === 'magazine/revision-conflict')
            ? 'outdated'
            : 'failed',
      });
    }
  };

  const apply = (suggestion: Suggestion) => {
    if (!ready || stale || disabled || ready.applied.includes(suggestion)) return;
    const start = ready.applied.reduce(
      (position, prior) =>
        prior.start < suggestion.start ? position + prior.replacementHtml.length - prior.sourceHtml.length : position,
      suggestion.start
    );
    if (!content.startsWith(suggestion.sourceHtml, start)) {
      setApplyMismatch(true);
      return;
    }
    onApply(content.slice(0, start) + suggestion.replacementHtml + content.slice(start + suggestion.sourceHtml.length));
    setReview({ ...ready, applied: [...ready.applied, suggestion] });
  };

  return (
    <section aria-label="AI 문단 검토" className="grid min-w-0 gap-3 rounded-card border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">AI 문단 검토</h2>
        <Button
          type="button"
          variant="contained"
          color="secondary"
          size="sm"
          disabled={disabled || !draftMatchesSaved || review.status === 'pending'}
          onClick={() => void startReview()}
        >
          {review.status === 'pending' ? '검토 중…' : '저장본 AI 검토'}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        저장본의 본문과 조건, 연결 자료를 검토합니다. 제안을 채택해도 저장하거나 발행하지 않습니다.
      </p>
      {!draftMatchesSaved && review.status !== 'pending' && !stale && (
        <p role="status" className="text-sm text-warning">
          본문이나 실사용 기록에 저장하지 않은 변경이 있습니다. 저장한 뒤 검토를 요청해 주세요.
        </p>
      )}
      {review.status === 'pending' && (
        <p role="status" className="text-sm">
          저장본을 검토하고 있습니다.
        </p>
      )}
      {review.status === 'failed' && (
        <p role="alert" className="text-sm text-destructive">
          검토를 완료하지 못했습니다. 다시 검토하거나 편집을 계속할 수 있습니다.
        </p>
      )}
      {review.status === 'outdated' && (
        <p role="status" className="text-sm text-warning">
          저장본이 바뀌어 검토하지 못했습니다. 최신 저장본을 확인해 주세요.
        </p>
      )}
      {stale && (
        <p role="status" className="text-sm text-warning">
          이전 검토본입니다. 현재 원고를 저장한 뒤 다시 검토해 주세요.
        </p>
      )}
      {ready && !stale && !ready.payload.suggestions.length && (
        <p role="status" className="text-sm">
          제안이 없습니다.
        </p>
      )}
      {!!ready?.payload.suggestions.length && (
        <ol className="grid gap-3">
          {ready.payload.suggestions.map((suggestion, index) => {
            const applied = ready.applied.includes(suggestion);
            return (
              <li
                key={suggestion.start}
                className="grid min-w-0 gap-3 rounded-md border border-border p-3 text-sm wrap-anywhere"
              >
                <h3 className="font-medium">제안 {index + 1}</h3>
                <dl className="grid gap-2">
                  {[
                    ['원문 문단', suggestion.original],
                    ['근거', suggestion.rationale],
                    ['수정안', suggestion.proposed],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="font-medium text-muted-foreground">{label}</dt>
                      <dd className="whitespace-pre-wrap">{value}</dd>
                    </div>
                  ))}
                </dl>
                {applied ? (
                  <p role="status" className="text-success">
                    편집 초안에 반영했습니다.
                  </p>
                ) : (
                  <Button
                    type="button"
                    variant="contained"
                    color="secondary"
                    size="sm"
                    className="justify-self-start"
                    disabled={Boolean(stale) || disabled}
                    onClick={() => apply(suggestion)}
                  >
                    이 문단에 반영
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
