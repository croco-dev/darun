'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  FeatureScreenshotEditorOnAdminDocument,
  ReplaceFeatureScreenshotReferencesOnAdminDocument,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminActions, AdminErrorState, AdminLoadingState, AdminModal } from '@darun/ui-admin';
import { notifications } from '@mantine/notifications';
import { useRef, useState } from 'react';

gql`
  query FeatureScreenshotEditorOnAdmin($featureId: ID!) {
    adminFeatureScreenshotEditor(featureId: $featureId) {
      availableScreenshots {
        id
        title
        imageAlt
        imageUrl
      }
      selectedScreenshotIds
      legacyScreenshots {
        id
        imageAlt
        imageUrl
      }
    }
  }

  mutation ReplaceFeatureScreenshotReferencesOnAdmin($featureId: ID!, $screenshotIds: [ID!]!) {
    replaceFeatureScreenshotReferences(featureId: $featureId, screenshotIds: $screenshotIds)
  }
`;

type Preview = { imageUrl: string; imageAlt: string };

function ScreenshotPreview({ imageUrl, imageAlt }: Preview) {
  return (
    <img
      src={imageUrl}
      alt={imageAlt}
      loading="lazy"
      className="h-12 w-16 shrink-0 rounded bg-surface-100 object-contain"
    />
  );
}

export function ProductFeatureScreenshotEditor({ featureId, onClose }: { featureId: string; onClose: () => void }) {
  const { data, error, loading, refetch } = useQuery(FeatureScreenshotEditorOnAdminDocument, {
    variables: { featureId },
    fetchPolicy: 'network-only',
  });
  const [replaceReferences, { loading: saving }] = useMutation(ReplaceFeatureScreenshotReferencesOnAdminDocument);
  const [draft, setDraft] = useState<string[] | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const submitting = useRef(false);
  const editor = data?.adminFeatureScreenshotEditor;
  const original = editor?.selectedScreenshotIds ?? [];
  const screens = editor?.availableScreenshots ?? [];
  const screensById = new Map(screens.map(screen => [screen.id, screen]));
  const selected = draft?.filter(id => screensById.has(id)) ?? original;
  const changed = selected.length !== original.length || selected.some((id, index) => id !== original[index]);

  function move(index: number, offset: number) {
    const destination = index + offset;
    if (destination < 0 || destination >= selected.length) return;
    const next = [...selected];
    [next[index], next[destination]] = [next[destination], next[index]];
    setDraft(next);
  }

  async function save() {
    if (submitting.current || !changed) return;
    submitting.current = true;
    setSaveError(null);
    try {
      const result = await replaceReferences({ variables: { featureId, screenshotIds: selected } });
      if (result.data?.replaceFeatureScreenshotReferences !== true) {
        throw new Error('화면 연결 저장을 확인하지 못했습니다.');
      }
      notifications.show({ message: '화면 연결을 저장했습니다.', color: 'teal' });
      onClose();
    } catch (cause) {
      if (
        CombinedGraphQLErrors.is(cause) &&
        cause.errors.some(error => error.extensions?.code === 'product-feature/invalid-screenshots')
      ) {
        setSaveError('화면 목록이 바뀌었습니다. 남은 선택과 순서를 확인한 뒤 다시 저장해 주세요.');
        await refetch().catch(() => {});
        return;
      }
      setSaveError(cause instanceof Error ? cause.message : '화면 연결을 저장하지 못했습니다.');
    } finally {
      submitting.current = false;
    }
  }

  function close() {
    if (!submitting.current) onClose();
  }

  return (
    <AdminModal opened onClose={close} title="기능 화면 연결" maxWidth="max-w-xl">
      {loading ? (
        <AdminLoadingState />
      ) : error ? (
        <AdminErrorState
          error={error}
          action={<Button onClick={() => void refetch().catch(() => {})}>다시 시도</Button>}
        />
      ) : (
        editor && (
          <div className="space-y-4 px-1">
            <fieldset className="space-y-2">
              <legend className="font-semibold text-dark-900">상품 스크린샷 선택</legend>
              {screens.length === 0 && <p className="text-sm text-dark-500">등록된 상품 스크린샷이 없습니다.</p>}
              {screens.map(screen => (
                <label
                  key={screen.id}
                  className="flex items-center gap-3 rounded-lg border border-dark-200 p-2 text-sm text-dark-900"
                >
                  <input
                    type="checkbox"
                    disabled={saving}
                    checked={selected.includes(screen.id)}
                    onChange={event =>
                      setDraft(
                        event.target.checked ? [...selected, screen.id] : selected.filter(id => id !== screen.id)
                      )
                    }
                    className="h-4 w-4 shrink-0"
                  />
                  <ScreenshotPreview {...screen} />
                  <span className="min-w-0 break-words">{screen.title || screen.imageAlt || '제목 없는 화면'}</span>
                </label>
              ))}
            </fieldset>
            <section aria-label="공개 표시 순서" className="space-y-2">
              <h3 className="font-semibold text-dark-900">공개 표시 순서</h3>
              {selected.length === 0 && <p className="text-sm text-dark-500">연결한 화면이 없습니다.</p>}
              <ol className="space-y-1">
                {selected.map((id, index) => {
                  const screen = screensById.get(id);
                  const title = screen?.title || screen?.imageAlt || '제목 없는 화면';
                  const name = screen?.imageAlt && screen.imageAlt !== title ? `${title} · ${screen.imageAlt}` : title;
                  return (
                    <li
                      key={id}
                      className="flex flex-wrap items-center justify-between gap-1 rounded-lg bg-surface-100 p-2 text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {screen && <ScreenshotPreview imageUrl={screen.imageUrl} imageAlt="" />}
                        <span className="min-w-0 break-words">
                          {index + 1}. {name}
                        </span>
                      </div>
                      <span className="flex gap-1">
                        <Button
                          type="button"
                          size="sm"
                          disabled={saving}
                          aria-disabled={index === 0}
                          className="aria-disabled:opacity-50"
                          onClick={() => move(index, -1)}
                          aria-label={`${name} 위로`}
                        >
                          위로
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={saving}
                          aria-disabled={index === selected.length - 1}
                          className="aria-disabled:opacity-50"
                          onClick={() => move(index, 1)}
                          aria-label={`${name} 아래로`}
                        >
                          아래로
                        </Button>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </section>
            {editor.legacyScreenshots.length > 0 && (
              <section aria-label="기존 기능 이미지" className="space-y-2">
                <h3 className="font-semibold text-dark-900">기존 기능 이미지</h3>
                <p className="text-sm text-dark-500">연결한 화면 뒤에 기존 순서로 표시됩니다.</p>
                <ul className="space-y-1">
                  {editor.legacyScreenshots.map(screen => (
                    <li key={screen.id} className="flex items-center gap-2 text-sm">
                      <ScreenshotPreview {...screen} />
                      <span className="min-w-0 break-words">{screen.imageAlt}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {saveError && (
              <p role="alert" className="text-sm text-cherry-600">
                {saveError}
              </p>
            )}
            <AdminActions>
              <Button type="button" variant="contained" color="secondary" disabled={saving} onClick={close}>
                취소
              </Button>
              <Button
                type="button"
                variant="contained"
                color="primary"
                disabled={saving || !changed}
                onClick={() => void save()}
              >
                {saving ? '저장 중...' : '화면 연결 저장'}
              </Button>
            </AdminActions>
          </div>
        )
      )}
    </AdminModal>
  );
}
