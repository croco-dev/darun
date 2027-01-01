'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  AdminScreenshotVisibleTextOnDetailSectionDocument,
  type ScreenshotVisibleTextEditorFieldsFragment,
  ScreenshotVisibleTextEditorFieldsFragmentDoc,
  UpdateScreenshotVisibleTextOnDetailSectionDocument,
  useFragment as readFragment,
  type VisualWritingIntent,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminConfirmDialog, useDiscardConfirmation } from '@darun/ui-admin';
import { useLayoutEffect, useRef, useState } from 'react';

gql`
  fragment ScreenshotVisibleTextEditorFields on AdminScreenshotVisibleText {
    id
    imageUrl
    imageAlt
    imageRevision
    visibleText
    basedOnImageRevision
    textVersion
    writingExamples {
      intent
      excerpt
    }
  }

  query AdminScreenshotVisibleTextOnDetailSection($productId: ID!, $id: ID!) {
    adminScreenshotVisibleText(productId: $productId, id: $id) {
      ...ScreenshotVisibleTextEditorFields
    }
  }

  mutation UpdateScreenshotVisibleTextOnDetailSection($input: UpdateScreenshotVisibleTextInput!) {
    updateScreenshotVisibleText(input: $input) {
      ...ScreenshotVisibleTextEditorFields
    }
  }
`;

type ScreenshotWritingExample = ScreenshotVisibleTextEditorFieldsFragment['writingExamples'][number];

const intentLabels = {
  DELETE_CONFIRMATION: '삭제 전 확인',
  PERMISSION_RATIONALE: '권한 요청 이유',
  RETRY_AFTER_FAILURE: '실패 후 재시도',
} satisfies Record<`${VisualWritingIntent}`, string>;
const intentOptions = Object.entries(intentLabels);
const maxExamples = 10;
const maxExcerptLength = 300;
const excerptTooLong = new RegExp(`^.{${maxExcerptLength + 1}}`, 'su');
const noExamples: readonly ScreenshotWritingExample[] = [];

type Feedback = { message: string; kind: 'error' | 'conflict' | 'status' };

function hasExample(examples: readonly ScreenshotWritingExample[], { intent, excerpt }: ScreenshotWritingExample) {
  return examples.some(example => example.intent === intent && example.excerpt === excerpt);
}

function isSameExamples(draft: readonly ScreenshotWritingExample[], saved: readonly ScreenshotWritingExample[]) {
  return draft.length === saved.length && draft.every(example => hasExample(saved, example));
}

function writingExamplesForSave(
  text: string | null,
  draft: readonly ScreenshotWritingExample[] | undefined,
  saved: readonly ScreenshotWritingExample[]
) {
  if (text === null) return [];
  if (!draft || isSameExamples(draft, saved)) return undefined;
  return draft.filter(example => text.includes(example.excerpt)).map(({ intent, excerpt }) => ({ intent, excerpt }));
}

function screenshotTextSaveError(error: unknown): Feedback {
  if (CombinedGraphQLErrors.is(error)) {
    for (const { message, extensions } of error.errors) {
      switch (extensions?.code) {
        case 'product-screenshot/image-changed':
        case 'product-screenshot/text-changed':
          return { kind: 'conflict', message };
        case 'product/invalid-args':
          return { kind: 'error', message };
      }
    }
  }
  return { kind: 'error', message: '화면 속 문구를 저장하지 못했습니다.' };
}

export function ScreenshotVisibleTextEditor({
  id,
  productId,
  onClose,
}: Readonly<{
  id: string;
  productId: string;
  onClose: () => void;
}>) {
  const {
    data,
    loading,
    error: queryError,
    refetch,
  } = useQuery(AdminScreenshotVisibleTextOnDetailSectionDocument, {
    variables: { id, productId },
    fetchPolicy: 'no-cache',
  });
  const [updateText, updating] = useMutation(UpdateScreenshotVisibleTextOnDetailSectionDocument, {
    fetchPolicy: 'no-cache',
  });
  const [latest, setLatest] = useState<ScreenshotVisibleTextEditorFieldsFragment>();
  const saved = latest ?? readFragment(ScreenshotVisibleTextEditorFieldsFragmentDoc, data?.adminScreenshotVisibleText);
  const [draft, setDraft] = useState<string>();
  const [exampleDraft, setExampleDraft] = useState<ScreenshotWritingExample[]>();
  const [unconfirmedExamples, setUnconfirmedExamples] = useState<
    { intent: VisualWritingIntent | ''; excerpt: string }[]
  >([]);
  const [excerpt, setExcerpt] = useState('');
  const [intent, setIntent] = useState<VisualWritingIntent | ''>('');
  const [missingSelection, setMissingSelection] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  const [reloading, setReloading] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const textArea = useRef<HTMLTextAreaElement>(null);
  const excerptArea = useRef<HTMLTextAreaElement>(null);
  const busy = updating.loading || loading || reloading;
  const conflicted = feedback?.kind === 'conflict';
  const stale = !!saved && saved.basedOnImageRevision !== null && saved.basedOnImageRevision !== saved.imageRevision;
  const value = draft ?? saved?.visibleText ?? '';
  const savedExamples = saved?.writingExamples ?? noExamples;
  const examples = exampleDraft ?? savedExamples;
  const dirty = value !== (saved?.visibleText ?? '') || !isSameExamples(examples, savedExamples);
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(dirty);
  const missingExcerptCount = examples.reduce((count, example) => count + Number(!value.includes(example.excerpt)), 0);
  const validExampleCount = examples.length - missingExcerptCount;
  const tooManyExamples = validExampleCount > maxExamples;
  let excerptError: string | undefined;
  if (excerpt && !excerpt.trim()) {
    excerptError = '공백만 있는 문구는 추가할 수 없습니다.';
  } else if (excerptTooLong.test(excerpt)) {
    excerptError = `발췌 문구는 ${maxExcerptLength}자까지 입력할 수 있습니다.`;
  } else if (excerpt && !value.includes(excerpt)) {
    excerptError = '화면에서 확인한 문구에 있는 내용을 그대로 입력해 주세요.';
  } else if (intent && hasExample(examples, { intent, excerpt })) {
    excerptError = '같은 의도에 같은 문구를 이미 추가했습니다.';
  }

  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);

  function useSelectedText() {
    const source = textArea.current;
    if (!source || source.selectionStart === source.selectionEnd) {
      setMissingSelection(true);
      return;
    }
    setExcerpt(source.value.slice(source.selectionStart, source.selectionEnd));
    setMissingSelection(false);
    excerptArea.current?.focus();
  }

  async function reload() {
    setReloading(true);
    try {
      const result = await refetch();
      const refreshed = readFragment(
        ScreenshotVisibleTextEditorFieldsFragmentDoc,
        result.data?.adminScreenshotVisibleText
      );
      if (!refreshed) throw new Error('Missing screenshot');
      const imageChanged = !!saved && refreshed.imageRevision !== saved.imageRevision;
      const added = exampleDraft?.filter(example => !hasExample(savedExamples, example)) ?? [];
      if (imageChanged) {
        setUnconfirmedExamples(previous => [
          ...new Map(
            [...previous, ...added, ...(excerpt ? [{ intent, excerpt }] : [])].map(example => [
              `${example.intent}:${example.excerpt}`,
              example,
            ])
          ).values(),
        ]);
        setExampleDraft(undefined);
        setExcerpt('');
        setIntent('');
        setMissingSelection(false);
      } else if (exampleDraft) {
        const removed = savedExamples.filter(example => !hasExample(exampleDraft, example));
        setExampleDraft([
          ...refreshed.writingExamples.filter(example => !hasExample(removed, example)),
          ...added.filter(example => !hasExample(refreshed.writingExamples, example)),
        ]);
      }
      setLatest(refreshed);
      setFeedback(
        imageChanged && (exampleDraft || excerpt)
          ? {
              kind: 'status',
              message: '이미지가 바뀌었습니다. 이전 이미지에서 작성한 발췌를 현재 이미지와 대조해 주세요.',
            }
          : undefined
      );
    } catch {
      setFeedback({
        kind: conflicted ? 'conflict' : 'error',
        message: '최신 이미지와 문구를 불러오지 못했습니다. 다시 불러와 주세요.',
      });
    } finally {
      setReloading(false);
    }
  }

  async function save(visibleText: string | null) {
    if (!saved || busy || conflicted || (visibleText !== null && (!visibleText.trim() || tooManyExamples))) return;
    setFeedback(undefined);
    const writingExamples = writingExamplesForSave(visibleText, exampleDraft, savedExamples);
    try {
      const result = await updateText({
        variables: {
          input: {
            id,
            productId,
            visibleText,
            expectedImageRevision: saved.imageRevision,
            expectedTextVersion: saved.textVersion,
            ...(writingExamples !== undefined && { writingExamples }),
          },
        },
      });
      const committed = readFragment(
        ScreenshotVisibleTextEditorFieldsFragmentDoc,
        result.data?.updateScreenshotVisibleText
      );
      if (!committed) throw new Error('Missing screenshot');
      setLatest(committed);
      setDraft(undefined);
      setExampleDraft(undefined);
      if (visibleText === null) {
        setExcerpt('');
        setIntent('');
        setMissingSelection(false);
      }
      setFeedback({
        kind: 'status',
        message: visibleText === null ? '저장된 문구를 지웠습니다.' : '화면 속 문구를 저장했습니다.',
      });
    } catch (error) {
      setFeedback(screenshotTextSaveError(error));
    }
  }

  return (
    <section
      aria-labelledby="screenshot-text-editor-heading"
      className="grid min-w-0 gap-3 rounded-lg border border-dark-150 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="screenshot-text-editor-heading" ref={heading} tabIndex={-1} className="text-sm font-semibold">
          화면 속 문구 수정
        </h3>
        <Button
          type="button"
          variant="text"
          size="sm"
          disabled={updating.loading}
          onClick={() => confirmDiscard(onClose)}
        >
          닫기
        </Button>
      </div>
      <output className="text-sm empty:sr-only">
        {loading ? '이미지와 문구를 불러오는 중입니다.' : feedback?.kind === 'status' && feedback.message}
      </output>
      {feedback && feedback.kind !== 'status' && (
        <p role="alert" className="text-sm text-destructive">
          {feedback.message}
        </p>
      )}
      {(queryError || conflicted) && (
        <div className="grid justify-items-start gap-2">
          {queryError && !feedback && (
            <p role="alert" className="text-sm text-destructive">
              이미지와 문구를 불러오지 못했습니다.
            </p>
          )}
          <Button
            type="button"
            variant="contained"
            color="secondary"
            size="sm"
            disabled={busy}
            onClick={() => void reload()}
          >
            최신 이미지와 문구 불러오기
          </Button>
        </div>
      )}
      {saved && (
        <div className="grid min-w-0 gap-4 md:grid-cols-2">
          <figure className="grid min-w-0 content-start gap-2">
            <figcaption className="text-sm font-medium">현재 이미지 · 버전 {saved.imageRevision}</figcaption>
            <img
              src={saved.imageUrl}
              alt={saved.imageAlt}
              className="max-h-96 w-full rounded bg-surface-100 object-contain"
            />
          </figure>
          <form
            className="grid min-w-0 content-start gap-2"
            onSubmit={event => {
              event.preventDefault();
              void save(value);
            }}
          >
            {stale && (
              <p className="text-sm">
                저장된 문구는 이미지 버전 {saved.basedOnImageRevision}에서 확인했습니다. 현재 이미지와 대조한 뒤
                저장하면 다시 공개됩니다.
              </p>
            )}
            {draft !== undefined && draft !== (saved.visibleText ?? '') && (
              <details className="min-w-0 text-sm">
                <summary className="cursor-pointer">저장된 문구 확인</summary>
                <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {saved.visibleText ?? '저장된 문구가 없습니다.'}
                </p>
              </details>
            )}
            <label htmlFor="screenshot-visible-text" className="text-sm font-medium">
              화면에서 확인한 문구
            </label>
            <p id="screenshot-visible-text-help" className="text-xs text-dark-600">
              저장하면 공개 화면 상세와 검색에 반영됩니다. 줄바꿈을 포함해 5,000자까지 입력할 수 있습니다.
            </p>
            <textarea
              ref={textArea}
              id="screenshot-visible-text"
              aria-describedby="screenshot-visible-text-help"
              rows={8}
              value={value}
              disabled={busy}
              onChange={event => {
                const text = event.target.value;
                setDraft(text === (saved.visibleText ?? '') ? undefined : text);
                setMissingSelection(false);
              }}
              className="w-full min-w-0 rounded border border-dark-200 px-2 py-1 text-sm"
            />
            <fieldset disabled={busy || conflicted} className="grid min-w-0 gap-2 border-t border-dark-150 pt-2">
              <legend className="pr-2 text-sm font-medium">문구 사례</legend>
              <p id="screenshot-excerpt-help" className="text-xs text-dark-600">
                위에서 문구를 선택하거나 발췌할 내용을 그대로 붙여 넣으세요. 발췌는 {maxExcerptLength}자까지, 사례는
                화면마다 {maxExamples}개까지 추가할 수 있습니다.
              </p>
              {unconfirmedExamples.length > 0 && (
                <details className="min-w-0 rounded bg-surface-100 p-2 text-sm" open>
                  <summary className="cursor-pointer font-medium">이전 이미지에서 작성한 발췌</summary>
                  <p className="mt-2 text-xs text-dark-600">
                    자동으로 저장되지 않습니다. 현재 이미지에서 확인한 문구만 다시 추가해 주세요.
                  </p>
                  <ul className="mt-2 grid gap-2">
                    {unconfirmedExamples.map(example => (
                      <li
                        key={`${example.intent}:${example.excerpt}`}
                        className="whitespace-pre-wrap [overflow-wrap:anywhere]"
                      >
                        {example.intent && (
                          <span className="block text-xs font-medium">{intentLabels[example.intent]}</span>
                        )}
                        {example.excerpt}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <Button type="button" variant="text" size="sm" className="justify-self-start" onClick={useSelectedText}>
                선택한 문구 가져오기
              </Button>
              <output className="text-sm empty:sr-only">
                {missingSelection && '위에서 발췌할 문구를 먼저 선택해 주세요.'}
              </output>
              <label htmlFor="screenshot-excerpt" className="text-sm font-medium">
                발췌 문구
              </label>
              <textarea
                ref={excerptArea}
                id="screenshot-excerpt"
                aria-describedby="screenshot-excerpt-help screenshot-excerpt-error"
                aria-invalid={!!excerptError}
                rows={2}
                value={excerpt}
                onChange={event => {
                  setExcerpt(event.target.value);
                  setMissingSelection(false);
                }}
                className="w-full min-w-0 rounded border border-dark-200 px-2 py-1 text-sm"
              />
              <output id="screenshot-excerpt-error" className="text-sm text-destructive empty:sr-only">
                {excerptError}
              </output>
              <label htmlFor="screenshot-excerpt-intent" className="text-sm font-medium">
                의도
              </label>
              <select
                id="screenshot-excerpt-intent"
                value={intent}
                onChange={event => setIntent(event.target.value as VisualWritingIntent | '')}
                className="w-full min-w-0 rounded border border-dark-200 bg-surface-100 px-2 py-1 text-sm"
              >
                <option value="">의도를 선택해 주세요</option>
                {intentOptions.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                className="justify-self-start"
                disabled={!intent || !excerpt || !!excerptError || validExampleCount >= maxExamples}
                onClick={() => {
                  if (!intent || !excerpt || excerptError || validExampleCount >= maxExamples) return;
                  setExampleDraft([...examples, { intent, excerpt }]);
                  setExcerpt('');
                  setMissingSelection(false);
                  excerptArea.current?.focus();
                }}
              >
                사례 추가
              </Button>
              <output className="text-xs text-dark-600">
                저장할 사례 {validExampleCount}/{maxExamples}개
              </output>
              {tooManyExamples && (
                <p role="alert" className="text-sm text-destructive">
                  사례를 {maxExamples}개 이하로 줄인 뒤 저장해 주세요.
                </p>
              )}
              <output className="text-sm text-destructive empty:sr-only">
                {missingExcerptCount > 0 && `수정한 문구에 없는 사례 ${missingExcerptCount}개는 저장할 때 제외됩니다.`}
              </output>
              {examples.length > 0 && (
                <ul className="grid gap-2">
                  {examples.map((example, index) => (
                    <li
                      key={`${example.intent}:${example.excerpt}`}
                      className="grid min-w-0 gap-1 rounded bg-surface-100 p-2"
                    >
                      <p className="text-xs font-medium">
                        {intentLabels[example.intent]}
                        {!value.includes(example.excerpt) && ' · 저장 시 제외'}
                      </p>
                      <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{example.excerpt}</p>
                      <Button
                        type="button"
                        variant="text"
                        size="sm"
                        className="justify-self-start"
                        aria-label={`${intentLabels[example.intent]} 사례 제거: ${example.excerpt}`}
                        onClick={() => setExampleDraft(examples.filter((_, otherIndex) => otherIndex !== index))}
                      >
                        사례 제거
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={busy || conflicted || !value.trim() || tooManyExamples}>
                {stale ? '현재 이미지에서 확인하고 저장' : '문구 저장'}
              </Button>
              <Button
                type="button"
                variant="contained"
                color="secondary"
                size="sm"
                disabled={busy || conflicted || saved.visibleText === null}
                onClick={() => setConfirmingClear(true)}
              >
                저장된 문구 지우기
              </Button>
            </div>
          </form>
        </div>
      )}
      <AdminConfirmDialog
        opened={confirmingClear}
        title="저장된 문구를 지울까요?"
        confirmLabel="문구 지우기"
        pending={updating.loading}
        onCancel={() => setConfirmingClear(false)}
        onConfirm={() => {
          setConfirmingClear(false);
          void save(null);
        }}
      >
        <p>공개 화면 상세와 검색에서 이 문구가 빠집니다. 지운 문구는 되돌릴 수 없으니 필요하면 먼저 복사해 두세요.</p>
        {!!saved?.writingExamples.length && <p>저장된 문구 사례도 함께 지워집니다.</p>}
        {(dirty || excerpt) && <p>아직 저장하지 않은 편집도 함께 버려집니다.</p>}
        <blockquote className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-surface-100 p-3 text-dark-800 [overflow-wrap:anywhere]">
          {saved?.visibleText}
        </blockquote>
      </AdminConfirmDialog>
      {discardGuard}
    </section>
  );
}
