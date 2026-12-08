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
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminConfirmDialog } from '@darun/ui-admin';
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

type Feedback = { message: string; kind: 'error' | 'conflict' | 'success' };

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
  const [feedback, setFeedback] = useState<Feedback>();
  const [reloading, setReloading] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = updating.loading || loading || reloading;
  const conflicted = feedback?.kind === 'conflict';
  const stale = !!saved && saved.basedOnImageRevision !== null && saved.basedOnImageRevision !== saved.imageRevision;
  const value = draft ?? saved?.visibleText ?? '';

  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);

  async function reload() {
    setReloading(true);
    try {
      const result = await refetch();
      const refreshed = readFragment(
        ScreenshotVisibleTextEditorFieldsFragmentDoc,
        result.data?.adminScreenshotVisibleText
      );
      if (!refreshed) throw new Error('Missing screenshot');
      setLatest(refreshed);
      setFeedback(undefined);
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
    if (!saved || busy || conflicted) return;
    setDraft(value);
    setFeedback(undefined);
    try {
      const result = await updateText({
        variables: {
          input: {
            id,
            productId,
            visibleText,
            expectedImageRevision: saved.imageRevision,
            expectedTextVersion: saved.textVersion,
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
      setFeedback({
        kind: 'success',
        message: visibleText === null ? '저장된 문구를 지웠습니다.' : '화면 속 문구를 저장했습니다.',
      });
    } catch (error) {
      if (CombinedGraphQLErrors.is(error)) {
        const cause = error.errors.find(({ extensions }) =>
          ['product-screenshot/image-changed', 'product-screenshot/text-changed', 'product/invalid-args'].includes(
            String(extensions?.code)
          )
        );
        if (cause) {
          setFeedback({
            kind: cause.extensions?.code === 'product/invalid-args' ? 'error' : 'conflict',
            message: cause.message,
          });
          return;
        }
      }
      setFeedback({ kind: 'error', message: '화면 속 문구를 저장하지 못했습니다.' });
    }
  }

  return (
    <section
      aria-labelledby="screenshot-text-editor-heading"
      className="grid min-w-0 gap-3 rounded-lg border border-dark-150 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="screenshot-text-editor-heading" ref={heading} tabIndex={-1} className="text-sm font-semibold">
          화면 속 문구 편집
        </h3>
        <Button type="button" variant="text" size="sm" disabled={updating.loading} onClick={onClose}>
          닫기
        </Button>
      </div>
      <output className="text-sm empty:sr-only">
        {loading ? '이미지와 문구를 불러오는 중입니다.' : feedback?.kind === 'success' && feedback.message}
      </output>
      {feedback && feedback.kind !== 'success' && (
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
              id="screenshot-visible-text"
              aria-describedby="screenshot-visible-text-help"
              rows={8}
              value={value}
              disabled={busy}
              onChange={event => setDraft(event.target.value)}
              className="w-full min-w-0 rounded border border-dark-200 px-2 py-1 text-sm"
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={busy || conflicted || !value.trim()}>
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
        <blockquote className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-surface-100 p-3 text-dark-800 [overflow-wrap:anywhere]">
          {saved?.visibleText}
        </blockquote>
      </AdminConfirmDialog>
    </section>
  );
}
