'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  AdminScreenshotComparisonEditorDocument,
  RemoveScreenshotComparisonDocument,
  SaveScreenshotComparisonDocument,
  type AdminScreenshotComparisonEditorQuery,
} from '@darun/provider-graphql';
import { Button, ChevronRight, cn } from '@darun/ui';
import { AdminConfirmDialog, AdminInput, AdminSelect, AdminTextarea, useDiscardConfirmation } from '@darun/ui-admin';
import { useId, useRef, useState } from 'react';

gql`
  query AdminScreenshotComparisonEditor($productId: ID!) {
    adminScreenshotComparisonEditor(productId: $productId) {
      groups {
        id
        title
        purpose
        revision
        items {
          screenshotId
          imageRevision
          label
        }
      }
      screenshots {
        id
        title
        imageRevision
        imageUrl
        imageAlt
      }
    }
  }

  query AdminScreenshotComparisonReferences($screenshotId: ID!) {
    adminScreenshotComparisonReferences(screenshotId: $screenshotId)
  }

  mutation SaveScreenshotComparison($draft: ScreenshotComparisonDraftInput!) {
    saveScreenshotComparison(draft: $draft)
  }

  mutation RemoveScreenshotComparison($productId: ID!, $id: ID!, $expectedRevision: Int!) {
    removeScreenshotComparison(productId: $productId, id: $id, expectedRevision: $expectedRevision)
  }
`;

type EditorData = AdminScreenshotComparisonEditorQuery['adminScreenshotComparisonEditor'];
type Source = EditorData['screenshots'][number];
type Draft = {
  id?: string;
  productId: string;
  expectedRevision: number;
  title: string;
  purpose: string;
  items: Array<Pick<EditorData['groups'][number]['items'][number], 'screenshotId' | 'imageRevision' | 'label'>>;
};

function sourceLabel(source: Source) {
  return source.title ? `${source.title} · ${source.imageAlt}` : source.imageAlt;
}

function beginDraft(productId: string, group?: EditorData['groups'][number]): Draft {
  if (!group) return { productId, title: '', purpose: '', expectedRevision: 0, items: [] };
  const { id, revision, title, purpose, items } = group;
  return {
    id,
    productId,
    expectedRevision: revision,
    title,
    purpose,
    items: items.map(({ screenshotId, imageRevision, label }) => ({ screenshotId, imageRevision, label })),
  };
}

function isEdited(opened: Draft, draft: Draft) {
  const content = ({ title, purpose, items }: Draft) => JSON.stringify({ title, purpose, items });
  return content(opened) !== content(draft);
}

export function ScreenshotComparisonEditor({ productId }: { productId: string }) {
  const sectionId = useId();
  const [active, setActive] = useState(false);
  const [openedDraft, setOpenedDraft] = useState(() => beginDraft(productId));
  const [draft, setDraft] = useState(openedDraft);
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(isEdited(openedDraft, draft), {
    title: '저장하지 않고 다른 묶음을 열까요?',
    message: '입력한 내용을 저장하지 않았습니다. 다른 묶음을 열면 입력한 내용이 사라집니다.',
  });
  const [candidate, setCandidate] = useState('');
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmingUnlink, setConfirmingUnlink] = useState(false);
  const writing = useRef(false);
  const query = useQuery(AdminScreenshotComparisonEditorDocument, {
    variables: { productId },
    skip: !active,
    fetchPolicy: 'no-cache',
  });
  const [save] = useMutation(SaveScreenshotComparisonDocument);
  const [remove] = useMutation(RemoveScreenshotComparisonDocument);
  const data = query.data?.adminScreenshotComparisonEditor ?? query.previousData?.adminScreenshotComparisonEditor;
  const screenshots = new Map(data?.screenshots.map(screen => [screen.id, screen]));
  const selected = new Set(draft.items.map(item => item.screenshotId));
  const choices = (data?.screenshots ?? []).filter(screen => !selected.has(screen.id));
  const selectedSource = choices.find(screen => screen.id === candidate);
  const savedGroup = draft.id ? data?.groups.find(group => group.id === draft.id) : undefined;
  const canSave =
    data &&
    draft.items.length >= 2 &&
    draft.title.trim() &&
    draft.purpose.trim() &&
    draft.items.every(item => item.label.trim());

  function openDraft(group?: EditorData['groups'][number]) {
    const next = beginDraft(productId, group);
    setOpenedDraft(next);
    setDraft(next);
  }

  function selectGroup(id: string) {
    openDraft(data?.groups.find(group => group.id === id));
    setCandidate('');
    setFailure('');
    setMessage('');
  }

  function setItems(items: Draft['items']) {
    setDraft(current => ({ ...current, items }));
  }

  function move(index: number, offset: number) {
    const items = [...draft.items];
    const target = index + offset;
    [items[index], items[target]] = [items[target]!, items[index]!];
    setItems(items);
  }

  async function saveDraft(unlink: boolean) {
    if (writing.current || (unlink ? draft.expectedRevision === 0 : !canSave)) return;
    writing.current = true;
    setBusy(true);
    setFailure('');
    setMessage('');
    try {
      const id = draft.id ?? crypto.randomUUID();
      const { expectedRevision } = draft;
      const submitted = { ...draft, id };
      if (!draft.id) setDraft(submitted);
      const savedId = unlink
        ? (await remove({ variables: { productId, id, expectedRevision } })).data?.removeScreenshotComparison && id
        : (await save({ variables: { draft: submitted } })).data?.saveScreenshotComparison;
      if (!savedId) throw new Error('저장 결과를 확인할 수 없습니다.');
      setMessage(unlink ? '비교 묶음을 해제했습니다.' : '비교 묶음을 저장했습니다.');
      try {
        const latest = await query.refetch();
        if (latest.error || !latest.data) throw latest.error ?? new Error('Missing comparison data');
        const group = !unlink && latest.data.adminScreenshotComparisonEditor.groups.find(row => row.id === savedId);
        openDraft(group || undefined);
        setCandidate('');
      } catch {
        openDraft();
        setFailure('목록을 새로 불러오지 못했습니다. 다시 불러온 뒤 편집해 주세요.');
      }
    } catch (error) {
      const message = CombinedGraphQLErrors.is(error)
        ? error.errors.find(
            ({ extensions }) => extensions?.code === 'CONFLICT' || extensions?.code === 'BAD_USER_INPUT'
          )?.message
        : undefined;
      setFailure(message ?? '변경 사항을 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  return (
    <div className={active ? 'mb-4 rounded-lg border border-dark-150 p-4' : '-mt-2 mb-2'}>
      <Button
        variant="text"
        color="secondary"
        type="button"
        size="sm"
        className="-ml-2 inline-flex min-h-10 items-center gap-1.5 px-2 py-1 font-medium xl:min-h-8 text-foreground hover:text-muted-foreground"
        aria-expanded={active}
        aria-controls={sectionId}
        onClick={() => setActive(value => !value)}
        disabled={busy}
      >
        <ChevronRight
          size={16}
          aria-hidden="true"
          className={cn(
            'shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
            active && 'rotate-90'
          )}
        />
        화면 비교 묶음
      </Button>
      <div id={sectionId} hidden={!active} className="mt-4 space-y-4">
        {query.loading && <p role="status">비교 묶음을 불러오는 중입니다.</p>}
        {query.error && (
          <p role="alert" className="text-destructive">
            비교 묶음을 불러오지 못했습니다.
          </p>
        )}
        {(query.error || data) && (
          <Button
            variant="contained"
            color="secondary"
            type="button"
            size="sm"
            disabled={busy || query.loading}
            onClick={() => void query.refetch().catch(() => undefined)}
          >
            최신 목록과 이미지 불러오기
          </Button>
        )}
        {failure && (
          <div className="space-y-2">
            <p role="alert" className="break-words text-destructive">
              {failure}
            </p>
            {draft.id && (
              <Button
                variant="contained"
                color="secondary"
                type="button"
                size="sm"
                disabled={busy || query.loading}
                onClick={() => {
                  void query
                    .refetch()
                    .then(result => {
                      if (result.error || !result.data) return;
                      const latest = result.data.adminScreenshotComparisonEditor.groups.find(
                        row => row.id === draft.id
                      );
                      if (!latest && draft.expectedRevision === 0) {
                        setFailure('아직 저장된 묶음이 없습니다. 입력한 내용은 그대로 있으니 다시 저장해 주세요.');
                        return;
                      }
                      openDraft(latest);
                      setFailure('');
                    })
                    .catch(() => undefined);
                }}
              >
                최신 저장본으로 다시 열기
              </Button>
            )}
          </div>
        )}
        {message && <p role="status">{message}</p>}
        {data && (
          <form
            className="space-y-4"
            onSubmit={event => {
              event.preventDefault();
              void saveDraft(false);
            }}
          >
            <fieldset disabled={busy || query.loading || Boolean(query.error)} className="min-w-0 space-y-4">
              <label className="block space-y-1 text-sm font-medium">
                <span>비교 묶음 선택</span>
                <AdminSelect
                  value={draft.expectedRevision === 0 ? '' : draft.id}
                  onChange={event => {
                    const { value } = event.currentTarget;
                    confirmDiscard(() => selectGroup(value));
                  }}
                >
                  <option value="">새 비교 묶음</option>
                  {data.groups.map(group => (
                    <option key={group.id} value={group.id}>
                      {group.title}
                    </option>
                  ))}
                </AdminSelect>
              </label>
              <label className="block space-y-1 text-sm font-medium">
                <span>묶음 제목</span>
                <AdminInput
                  maxLength={120}
                  required
                  value={draft.title}
                  onChange={event => setDraft(current => ({ ...current, title: event.target.value }))}
                />
              </label>
              <label className="block space-y-1 text-sm font-medium">
                <span>비교 목적</span>
                <AdminTextarea
                  rows={3}
                  maxLength={1000}
                  required
                  value={draft.purpose}
                  onChange={event => setDraft(current => ({ ...current, purpose: event.target.value }))}
                />
              </label>
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-0 grow space-y-1 text-sm font-medium">
                  <span>추가할 스크린샷</span>
                  <AdminSelect value={candidate} onChange={event => setCandidate(event.currentTarget.value)}>
                    <option value="">이 상품의 스크린샷 선택</option>
                    {choices.map(screen => (
                      <option key={screen.id} value={screen.id}>
                        {sourceLabel(screen)}
                      </option>
                    ))}
                  </AdminSelect>
                </label>
                <Button
                  variant="contained"
                  color="secondary"
                  type="button"
                  size="sm"
                  disabled={!selectedSource || draft.items.length >= 4}
                  onClick={() => {
                    if (!selectedSource) return;
                    setItems([
                      ...draft.items,
                      { screenshotId: selectedSource.id, imageRevision: selectedSource.imageRevision, label: '' },
                    ]);
                    setCandidate('');
                  }}
                >
                  비교 화면 추가
                </Button>
              </div>
              <p className="text-sm text-dark-600">화면 2~4개를 고르고 각 화면의 차이를 라벨에 적어 주세요.</p>
              {draft.items.length > 0 && (
                <section aria-label="비교 미리보기">
                  <h3 className="mb-2 text-base font-semibold">비교 미리보기</h3>
                  <ol className="grid gap-3 sm:grid-cols-2">
                    {draft.items.map((item, index) => {
                      const screenshot = screenshots.get(item.screenshotId);
                      const stale = screenshot && screenshot.imageRevision !== item.imageRevision;
                      return (
                        <li key={item.screenshotId} className="min-w-0 space-y-2 rounded-lg border border-dark-150 p-3">
                          {screenshot && (
                            <img
                              src={screenshot.imageUrl}
                              alt={screenshot.imageAlt}
                              className="mx-auto max-h-60 max-w-full object-contain"
                              loading="lazy"
                            />
                          )}
                          <label className="block space-y-1 text-sm font-medium">
                            <span>화면 {index + 1} 라벨</span>
                            <AdminInput
                              maxLength={120}
                              required
                              value={item.label}
                              onChange={event => {
                                const label = event.currentTarget.value;
                                setItems(draft.items.map(row => (row === item ? { ...row, label } : row)));
                              }}
                            />
                          </label>
                          {stale && (
                            <div className="space-y-2">
                              <p className="text-sm text-dark-700">
                                이미지가 교체되었습니다. 새 이미지에서 라벨을 확인한 뒤 저장하면 다시 공개됩니다.
                              </p>
                              <Button
                                variant="contained"
                                color="secondary"
                                type="button"
                                size="sm"
                                onClick={() =>
                                  setItems(
                                    draft.items.map(row =>
                                      row === item ? { ...row, imageRevision: screenshot.imageRevision } : row
                                    )
                                  )
                                }
                              >
                                새 이미지에서 라벨 확인
                              </Button>
                            </div>
                          )}
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="contained"
                              color="secondary"
                              size="sm"
                              type="button"
                              aria-label={`화면 ${index + 1} 앞으로`}
                              disabled={index === 0}
                              onClick={() => move(index, -1)}
                            >
                              앞으로
                            </Button>
                            <Button
                              variant="contained"
                              color="secondary"
                              size="sm"
                              type="button"
                              aria-label={`화면 ${index + 1} 뒤로`}
                              disabled={index === draft.items.length - 1}
                              onClick={() => move(index, 1)}
                            >
                              뒤로
                            </Button>
                            <Button
                              variant="contained"
                              color="secondary"
                              size="sm"
                              type="button"
                              aria-label={`화면 ${index + 1} 해제`}
                              onClick={() => setItems(draft.items.filter(row => row !== item))}
                            >
                              해제
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="contained" color="primary" size="sm" disabled={!canSave}>
                  {busy ? '저장 중…' : '비교 묶음 저장'}
                </Button>
                {draft.expectedRevision > 0 && (
                  <Button
                    type="button"
                    variant="text"
                    color="danger"
                    size="sm"
                    onClick={() => setConfirmingUnlink(true)}
                  >
                    묶음 전체 해제
                  </Button>
                )}
              </div>
            </fieldset>
          </form>
        )}
      </div>
      {discardGuard}
      <AdminConfirmDialog
        opened={confirmingUnlink}
        title="비교 묶음을 해제할까요?"
        confirmLabel="묶음 해제"
        onConfirm={() => {
          setConfirmingUnlink(false);
          void saveDraft(true);
        }}
        onCancel={() => setConfirmingUnlink(false)}
      >
        {savedGroup && <p className="font-medium text-foreground [overflow-wrap:anywhere]">{savedGroup.title}</p>}
        <p>
          저장된 묶음의 제목·목적과 화면별 라벨이 지워지고 되돌릴 수 없습니다. 아직 저장하지 않은 편집도 함께
          버려집니다. 원본 스크린샷{savedGroup ? ` ${savedGroup.items.length}개` : ''}는 그대로 남습니다.
        </p>
      </AdminConfirmDialog>
    </div>
  );
}
