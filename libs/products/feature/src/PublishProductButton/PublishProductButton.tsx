'use client';

import { Button } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import { type ReactNode, useId, useState } from 'react';
import { useProductPublishReview } from './useProductPublishReview';
import { usePublishProductButton, type PublishProductButtonProps } from './usePublishProductButton';

export function PublishProductButton(props: PublishProductButtonProps) {
  return <ProductPublishControl key={props.slug} {...props} />;
}

function ProductPublishControl({ slug, onPublished }: PublishProductButtonProps) {
  const [open, setOpen] = useState(false);
  const reviewId = useId();
  const publish = usePublishProductButton({ slug, onPublished });
  const showReview = open && !publish.isPublished;

  return (
    <>
      <Button
        type="button"
        variant="contained"
        color={publish.isPublished ? 'secondary' : 'primary'}
        size="sm"
        disabled={publish.isPublished || publish.loading}
        aria-expanded={showReview}
        aria-controls={showReview ? reviewId : undefined}
        onClick={() => setOpen(value => !value)}
      >
        {publish.isPublished ? '발행 완료' : '발행 전 확인'}
      </Button>
      {showReview && <ProductPublishReview id={reviewId} slug={slug} publication={publish} />}
    </>
  );
}

const presence = (exists: boolean) => (exists ? '입력됨' : '미입력');
const linkStatuses: Record<string, string> = {
  READY: '공식 역할과 URL 형식 확인',
  MISSING: '미입력',
  UNCLASSIFIED: '미확인 · 역할 미지정 링크 있음',
  INVALID: '확인 필요 · 공식 링크 URL 형식 오류',
};
const translationStatuses: Record<string, string> = {
  CURRENT: '최신 원문과 일치',
  STALE: '이전 원문의 번역',
  MISSING: '번역 없음',
  NOT_NEEDED: '원문 미입력',
};
const translationFields = [
  ['name', '이름'],
  ['summary', '요약'],
  ['description', '본문'],
] as const;
const observationTime = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Seoul',
});

function ReviewRow({ label, edit, children }: { label: string; edit: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(5rem,1fr)_minmax(0,2fr)_auto] gap-2 py-2">
      <dt className="font-medium">{label}</dt>
      <dd>{children}</dd>
      <dd>
        <a className="underline underline-offset-2" href={`#${edit}`} aria-label={`${label} 편집 위치로 이동`}>
          이동
        </a>
      </dd>
    </div>
  );
}

const ProductPublishReview = bind(useProductPublishReview, ProductPublishReviewView, {
  displayName: 'ProductPublishReview',
});

function ProductPublishReviewView({
  id,
  publishing,
  loading,
  error,
  review,
  reviewChanged,
  legacyApi,
  canPublish,
  refresh,
  publish,
}: ReturnType<typeof useProductPublishReview>) {
  const translation = review?.translation;
  const rows = review
    ? [
        {
          label: '이름',
          status: presence(review.hasName),
          edit: 'product-edit-basic',
        },
        {
          label: '요약',
          status: presence(review.hasSummary),
          edit: 'product-edit-basic',
        },
        {
          label: '본문',
          status: presence(review.hasDescription),
          edit: 'product-edit-description',
        },
        {
          label: '카테고리',
          status: presence(review.hasCategory),
          edit: 'product-edit-category',
        },
        {
          label: '공식 링크',
          status: linkStatuses[review.officialLinkStatus] ?? '확인 실패',
          edit: 'product-edit-links',
        },
        {
          label: '로고',
          status: presence(review.hasLogo),
          edit: 'product-edit-basic',
        },
        {
          label: '스크린샷',
          status: presence(review.hasScreenshot),
          edit: 'product-edit-screenshots',
        },
      ]
    : [];

  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className="basis-full min-w-0 rounded-lg border border-border bg-background p-4"
    >
      <h2 id={`${id}-heading`} className="text-sm font-semibold">
        발행 준비 상태
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        저장된 항목을 확인합니다. 선택 항목은 비워 둔 채 발행할 수 있습니다.
      </p>
      {loading && (
        <p role="status" className="mt-3 text-sm">
          준비 상태 확인 중…
        </p>
      )}
      {!loading && !review && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {legacyApi
            ? '현재 API에서는 준비 상태를 확인할 수 없습니다. 기존 방식으로 서비스를 발행할 수 있습니다.'
            : error
              ? '준비 상태를 불러오지 못했습니다.'
              : '서비스 정보를 찾지 못했습니다.'}
        </p>
      )}
      {!loading && review && (
        <>
          <dl className="my-3 divide-y divide-border text-sm">
            {rows.map(({ label, status, edit }) => (
              <ReviewRow key={label} label={label} edit={edit}>
                {status}
              </ReviewRow>
            ))}
            <ReviewRow label="영어 번역" edit="product-edit-translation">
              {translation ? (
                <>
                  <ul>
                    {translationFields.map(([field, label]) => (
                      <li key={field}>
                        {label} · {translationStatuses[translation[field].status] ?? '확인 실패'}
                      </li>
                    ))}
                  </ul>
                  {translation.latestJobFailed && <p>최근 영어 번역 작업 실패</p>}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {observationTime.format(new Date(translation.observedAt))} 기준
                  </p>
                  <details className="mt-1 text-xs">
                    <summary>비교한 원문 해시</summary>
                    <ul className="mt-1 space-y-1">
                      {translationFields.map(([field, label]) => (
                        <li key={field}>
                          {label} · <code className="break-all">{translation[field].sourceHash ?? '없음'}</code>
                        </li>
                      ))}
                    </ul>
                  </details>
                </>
              ) : (
                '확인 실패'
              )}
            </ReviewRow>
          </dl>
          {review.publishedAt && (
            <p role="status" className="mb-3 text-sm">
              이미 발행된 서비스입니다.
            </p>
          )}
        </>
      )}
      {reviewChanged && (
        <p role="alert" className="mb-3 text-sm text-warning">
          검토 이후 서비스 정보가 바뀌었습니다. 다시 확인해 주세요.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="contained"
          color="secondary"
          disabled={loading || publishing}
          onClick={() => void refresh()}
        >
          다시 확인
        </Button>
        <Button
          type="button"
          size="sm"
          variant="contained"
          color="primary"
          disabled={!canPublish}
          onClick={() => void publish()}
        >
          {publishing ? '발행 중…' : '서비스 발행'}
        </Button>
      </div>
    </section>
  );
}
