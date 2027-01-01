'use client';

import { gql } from '@apollo/client';
import { skipToken, useQuery } from '@apollo/client/react';
import { productDescriptionOmissionNotice, splitProductUsageConditions } from '@darun/products-domain/info';
import { GetProductDescriptionCandidateReviewDocument } from '@darun/provider-graphql';
import { Button, RefreshCw, Sparkles } from '@darun/ui';
import { AdminInput, AdminModal } from '@darun/ui-admin';
import DOMPurify from 'dompurify';
import { type ReactNode, useState } from 'react';
import { ProductDescriptionCandidateComparison } from './ProductDescriptionCandidateComparison';
import { ProductDescriptionEvidencePicker } from './ProductDescriptionEvidencePicker';
import { useGenerateProductDescriptionButton } from './useGenerateProductDescriptionButton';

gql(`
  fragment ProductDescriptionReviewParagraphFields on ProductDescriptionReviewParagraph {
    text
    evidenceRefs
    bullets
    link { label url }
  }

  query GetProductDescriptionCandidateReview($jobId: String!, $slug: String!) {
    productDescriptionCandidateReview(jobId: $jobId, slug: $slug) {
      currentDescriptionHtml
      snapshot {
        baseDescriptionHtml
        evidence {
          id kind title text url displayText alt platform screenType description stepCount stepCaptions hostname snippet
        }
        candidateDocument {
          intro { ...ProductDescriptionReviewParagraphFields }
          sections { title paragraphs { ...ProductDescriptionReviewParagraphFields } }
          recommendedIf { ...ProductDescriptionReviewParagraphFields }
          closing { ...ProductDescriptionReviewParagraphFields }
        }
      }
    }
  }
`);

interface GenerateProductDescriptionButtonProps {
  slug: string;
  descriptionJobId?: string;
  /** Called without an ID once the candidate in the address has been applied or imported. */
  onJobChange?: (id: string | undefined) => void;
  onSaved?: (productId: string) => void;
  onEditUsageConditions?: () => void;
  onImportCandidate?: (jobId: string) => Promise<void>;
  importReplacesDraft?: boolean;
  applyDisabled?: boolean;
  /** Places the generate button and the less frequent tools separately; dialogs always render alongside. */
  children?: (parts: { generate: ReactNode; chooseEvidence: ReactNode; reopenJob: ReactNode }) => ReactNode;
}

export function GenerateProductDescriptionButton({
  slug,
  descriptionJobId,
  onJobChange,
  onSaved,
  onEditUsageConditions,
  onImportCandidate,
  importReplacesDraft,
  applyDisabled,
  children,
}: GenerateProductDescriptionButtonProps) {
  const {
    handleGenerate,
    isGenerating,
    candidateJob,
    isPreviewOpen,
    closePreview,
    isApplying,
    handleApply,
    jobIdInput,
    setJobIdInput,
    isReopening,
    handleReopenJob,
    staleApplyNotice,
  } = useGenerateProductDescriptionButton(slug, descriptionJobId, onJobChange, onSaved);
  const address = JSON.stringify([slug, descriptionJobId]);
  const [evidencePicker, setEvidencePicker] = useState({ address, open: false });
  if (evidencePicker.address !== address) setEvidencePicker({ address, open: false });
  const showEvidencePicker = evidencePicker.address === address && evidencePicker.open;
  const closeEvidencePicker = () => setEvidencePicker({ address, open: false });
  const candidateHtml = candidateJob?.candidateHtml ?? '';
  const { body, block } = splitProductUsageConditions(candidateHtml);
  const { data, loading, refetch } = useQuery(
    GetProductDescriptionCandidateReviewDocument,
    isPreviewOpen && candidateJob ? { variables: { jobId: candidateJob.id, slug }, fetchPolicy: 'no-cache' } : skipToken
  );
  const review = data?.productDescriptionCandidateReview;
  const omissionNotice = productDescriptionOmissionNotice(candidateJob?.message);

  const handleClick = () => {
    handleGenerate().catch(() => {});
  };

  const generate = (
    <Button
      onClick={handleClick}
      disabled={isGenerating || isApplying}
      variant="contained"
      color="secondary"
      size="sm"
      className="gap-2"
    >
      {isGenerating ? (
        <RefreshCw size={16} className="shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      ) : (
        <Sparkles size={16} className="shrink-0" aria-hidden="true" />
      )}
      <span className="whitespace-nowrap">{isGenerating ? 'AI 소개 생성 중...' : 'AI 소개 생성'}</span>
    </Button>
  );
  const chooseEvidence = (
    <Button
      type="button"
      variant="text"
      color="secondary"
      size="sm"
      className="min-h-10 justify-start xl:min-h-9"
      onClick={() => setEvidencePicker({ address, open: true })}
      disabled={isGenerating || isApplying}
    >
      생성 근거 선택
    </Button>
  );
  const reopenJob = (
    <form
      className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center"
      onSubmit={event => {
        event.preventDefault();
        void handleReopenJob();
      }}
    >
      <label htmlFor={`candidate-job-id-${slug}`} className="sr-only">
        후보 작업 ID로 다시 열기
      </label>
      <AdminInput
        id={`candidate-job-id-${slug}`}
        name="candidateJobId"
        value={jobIdInput}
        onChange={event => setJobIdInput(event.currentTarget.value)}
        placeholder="후보 작업 ID로 다시 열기"
        disabled={isReopening || isGenerating}
        className="sm:max-w-56"
      />
      <Button
        type="submit"
        variant="base"
        color="secondary"
        size="sm"
        disabled={isReopening || isGenerating || !jobIdInput.trim()}
      >
        <span className="whitespace-nowrap">{isReopening ? '여는 중...' : '후보 다시 열기'}</span>
      </Button>
    </form>
  );

  return (
    <>
      {children ? (
        children({ generate, chooseEvidence, reopenJob })
      ) : (
        <>
          {generate}
          {chooseEvidence}
          {reopenJob}
        </>
      )}
      {showEvidencePicker && (
        <ProductDescriptionEvidencePicker
          slug={slug}
          submitting={isGenerating}
          onClose={closeEvidencePicker}
          onSubmit={ids => void handleGenerate(ids, closeEvidencePicker)}
        />
      )}

      <AdminModal
        opened={isPreviewOpen && !showEvidencePicker}
        onClose={closePreview}
        title="AI 소개 초안 검토"
        maxWidth="max-w-4xl"
      >
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground break-words [word-break:keep-all]">
            {onImportCandidate
              ? importReplacesDraft
                ? '가져오면 저장된 수정본의 본문을 후보로 교체합니다. 수정본의 이름과 요약은 유지됩니다.'
                : '가져온 후보는 수정본에 저장됩니다. 변경을 검토한 뒤 공개할 수 있습니다.'
              : '생성된 AI 소개 초안입니다. 사실에 부합하는지 검토 후 [적용하기]를 눌러 제품 소개로 반영하세요.'}
          </p>
          {omissionNotice && <p className="text-xs text-warning">{omissionNotice}</p>}
          {candidateJob?.id && <p className="text-xs text-muted-foreground">후보 작업 ID: {candidateJob.id}</p>}
          <p className="text-xs text-muted-foreground">
            현재 제품: {slug} · 후보 대상 제품 ID: {candidateJob?.productId ?? '알 수 없음'}
          </p>
          {candidateJob?.appliedAt && (
            <p className="text-xs text-muted-foreground">
              과거에 적용된 후보입니다. 다시 적용해도 이후 사람 편집을 덮어쓰지 않습니다.
            </p>
          )}
          {staleApplyNotice && (
            <div className="rounded-lg border border-warning-border bg-warning-subtle p-3" role="alert">
              <p className="text-xs font-semibold text-warning">적용 보류 · 후보의 생성 기준이 변경되었습니다.</p>
              <p className="mt-1 text-xs text-warning">{staleApplyNotice}</p>
              <p className="mt-1 text-xs text-warning">
                수동 편집은 유지됩니다. 새 근거로 다시 생성한 뒤 검토해 주세요.
              </p>
            </div>
          )}

          {isPreviewOpen && (
            <div className="space-y-2">
              {loading ? (
                <p role="status" className="text-sm text-muted-foreground">
                  현재 저장 본문을 불러오는 중입니다.
                </p>
              ) : review ? (
                <ProductDescriptionCandidateComparison review={review} candidateHtml={candidateHtml} />
              ) : (
                <div className="flex flex-wrap items-center gap-2" role="alert">
                  <p className="text-sm text-destructive">비교 자료를 불러오지 못했습니다.</p>
                  <Button type="button" variant="base" size="sm" onClick={() => void refetch().catch(() => {})}>
                    다시 불러오기
                  </Button>
                </div>
              )}
            </div>
          )}

          {isPreviewOpen && (
            <details open={!review}>
              <summary className="cursor-pointer text-sm font-medium">후보 본문 미리보기</summary>
              <div className="max-h-[60vh] space-y-3 overflow-y-auto rounded-lg border border-dark-200 bg-surface-50 p-4 text-sm text-dark-800 [overflow-wrap:anywhere]">
                <div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(body) }} />
                {block && (
                  <div className="space-y-2 border-t border-dark-200 pt-3 [&_a]:underline [&_a]:underline-offset-2">
                    <p className="text-xs font-semibold text-dark-600">생성 당시 편집자가 작성한 문구</p>
                    <div
                      dangerouslySetInnerHTML={{
                        __html: DOMPurify.sanitize(block),
                      }}
                    />
                    {onEditUsageConditions && (
                      <Button
                        type="button"
                        variant="base"
                        color="secondary"
                        size="sm"
                        disabled={isApplying}
                        onClick={() => {
                          closePreview();
                          onEditUsageConditions();
                        }}
                      >
                        사용 조건 수정
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </details>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-border">
            <Button type="button" variant="contained" color="secondary" onClick={closePreview} disabled={isApplying}>
              <span className="whitespace-nowrap">닫기</span>
            </Button>
            <Button
              type="button"
              variant="contained"
              color="primary"
              onClick={() => handleApply(onImportCandidate).catch(() => {})}
              disabled={
                isApplying || !candidateJob || applyDisabled || Boolean(onImportCandidate && candidateJob.appliedAt)
              }
            >
              <span className="whitespace-nowrap">
                {onImportCandidate
                  ? isApplying
                    ? '가져오는 중...'
                    : '수정본으로 가져오기'
                  : isApplying
                    ? '적용 중...'
                    : '적용하기'}
              </span>
            </Button>
          </div>
        </div>
      </AdminModal>
    </>
  );
}
