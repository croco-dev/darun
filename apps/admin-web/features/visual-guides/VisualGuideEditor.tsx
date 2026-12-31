'use client';

import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  AdminVisualGuideEditorDocument,
  type AdminVisualGuideEditorQuery,
  SaveVisualGuideEditorDocument,
  UnpublishVisualGuideEditorDocument,
  useFragment as readFragment,
  type VisualGuideEditorScreenshotFragment,
  VisualGuideEditorScreenshotFragmentDoc,
} from '@darun/provider-graphql';
import { ArrowDown, ArrowUp, Button, Chip } from '@darun/ui';
import {
  AdminActions,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminModal,
  AdminPanel,
  AdminSectionBody,
  AdminSectionHeader,
  AdminTextarea,
  useUnsavedChangesGuard,
} from '@darun/ui-admin';
import { useRouter } from '@darun/utils-router';
import { useRef, useState } from 'react';
import { VisualGuideScreenshotPicker } from './VisualGuideScreenshotPicker';

type Guide = NonNullable<AdminVisualGuideEditorQuery['adminVisualGuide']>;
type DraftItem = {
  screenshotId: string;
  imageRevision: number;
  reason: string;
  screenshot: VisualGuideEditorScreenshotFragment | null;
};

const itemLimit = 30;

type SavedDraft = Pick<DraftItem, 'screenshotId' | 'imageRevision' | 'reason'>[];

// What a save writes; comparing it to the last saved copy tells whether leaving would lose work.
function draftKey(title: string, slug: string, introduction: string, items: SavedDraft) {
  return JSON.stringify([
    title,
    slug,
    introduction,
    items.map(({ screenshotId, imageRevision, reason }) => [screenshotId, imageRevision, reason]),
  ]);
}

export function VisualGuideEditor({ slug }: { slug?: string }) {
  return slug ? <SavedVisualGuide slug={slug} /> : <GuideForm />;
}

function SavedVisualGuide({ slug }: { slug: string }) {
  const { data, error, loading, refetch } = useQuery(AdminVisualGuideEditorDocument, {
    variables: { slug },
    fetchPolicy: 'no-cache',
  });
  if (loading) return <AdminLoadingState />;
  if (error) {
    return (
      <AdminPanel className="max-w-3xl">
        <AdminErrorState
          title="자료집을 불러오지 못했습니다."
          error={error}
          action={
            <Button variant="contained" color="secondary" onClick={() => void refetch()}>
              다시 불러오기
            </Button>
          }
        />
      </AdminPanel>
    );
  }
  if (!data?.adminVisualGuide) {
    return (
      <AdminPanel className="max-w-3xl">
        <AdminEmptyState title="자료집을 찾을 수 없습니다." />
      </AdminPanel>
    );
  }
  return <GuideForm key={slug} guide={data.adminVisualGuide} />;
}

function GuideForm({ guide }: { guide?: Guide }) {
  const router = useRouter();
  const [save, { loading: saving }] = useMutation(SaveVisualGuideEditorDocument);
  const [unpublish, { loading: unpublishing }] = useMutation(UnpublishVisualGuideEditorDocument);
  const [openingSaved, setOpeningSaved] = useState(false);
  const busy = saving || unpublishing || openingSaved;
  const statusMessage = useRef<HTMLOutputElement>(null);
  const [slug, setSlug] = useState(guide?.slug ?? '');
  const [title, setTitle] = useState(guide?.title ?? '');
  const [introduction, setIntroduction] = useState(guide?.introduction ?? '');
  const [revision, setRevision] = useState(guide?.revision ?? 0);
  const [published, setPublished] = useState(guide?.published ?? false);
  const [items, setItems] = useState<DraftItem[]>(() =>
    (guide?.items ?? []).map(item => ({
      ...item,
      screenshot: readFragment(VisualGuideEditorScreenshotFragmentDoc, item.screenshot),
    }))
  );
  const [preview, setPreview] = useState(false);
  const [savedTitle, setSavedTitle] = useState(guide?.title ?? '');
  const [savedKey, setSavedKey] = useState(() =>
    draftKey(guide?.title ?? '', guide?.slug ?? '', guide?.introduction ?? '', guide?.items ?? [])
  );
  const leaveGuard = useUnsavedChangesGuard(draftKey(title, slug, introduction, items) !== savedKey);
  const [confirmingPublish, setConfirmingPublish] = useState(false);
  const [confirmingUnpublish, setConfirmingUnpublish] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [conflict, setConflict] = useState(false);
  const previewItems = items.flatMap(item =>
    item.screenshot?.imageRevision === item.imageRevision ? [{ screenshot: item.screenshot, reason: item.reason }] : []
  );
  const canSave = Boolean(
    slug.trim() && title.trim() && introduction.trim() && items.every(item => item.reason.trim())
  );

  function add(screenshot: VisualGuideEditorScreenshotFragment) {
    setItems(current =>
      current.length < itemLimit && current.every(item => item.screenshotId !== screenshot.id)
        ? [...current, { screenshotId: screenshot.id, imageRevision: screenshot.imageRevision, reason: '', screenshot }]
        : current
    );
  }

  function patchItem(id: string, change: Partial<Pick<DraftItem, 'reason' | 'imageRevision'>>) {
    setItems(current => current.map(item => (item.screenshotId === id ? { ...item, ...change } : item)));
  }

  function move(index: number, direction: -1 | 1) {
    setItems(current => {
      const moved = [...current];
      const from = moved[index];
      const to = moved[index + direction];
      if (!from || !to) return current;
      moved[index] = to;
      moved[index + direction] = from;
      return moved;
    });
  }

  function clearFeedback() {
    setError('');
    setNotice('');
    setConflict(false);
  }

  function reportWriteError(cause: unknown, fallback: string) {
    const graphError = CombinedGraphQLErrors.is(cause) ? cause.errors[0] : null;
    const code = graphError?.extensions?.['code'];
    setConflict(code === 'CONFLICT' && !!guide);
    setError(graphError && (code === 'CONFLICT' || code === 'BAD_USER_INPUT') ? graphError.message : fallback);
  }

  async function submit(publish: boolean) {
    clearFeedback();
    try {
      const result = await save({
        variables: {
          draft: {
            slug,
            title,
            introduction,
            expectedRevision: revision,
            items: items.map(({ screenshotId, imageRevision, reason }) => ({ screenshotId, imageRevision, reason })),
          },
          publish,
        },
      });
      if (!result.data) throw new Error('Missing guide revision');
      setRevision(result.data.saveVisualGuide);
      setSavedTitle(title);
      setSavedKey(draftKey(title, slug, introduction, items));
      if (publish) {
        setPublished(true);
        setPreview(false);
      }
      setNotice(publish ? '자료집을 발행했습니다.' : '자료집을 저장했습니다.');
      if (!guide) {
        // The saved guide opens in a new form, so anything typed here while it loads would be lost.
        setOpeningSaved(true);
        router.replace(`/visual-guides/${slug}`);
      } else if (title !== savedTitle) {
        // The page header above the form is rendered on the server.
        router.refresh();
      }
    } catch (cause) {
      reportWriteError(cause, '자료집을 저장하지 못했습니다. 입력한 내용은 유지됩니다.');
    }
  }

  async function stopPublishing() {
    clearFeedback();
    try {
      const result = await unpublish({ variables: { slug, expectedRevision: revision } });
      if (!result.data) throw new Error('Missing guide revision');
      setRevision(result.data.unpublishVisualGuide);
      setPublished(false);
      setPreview(false);
      setConfirmingUnpublish(false);
      setNotice('자료집 공개를 중지했습니다.');
      requestAnimationFrame(() => statusMessage.current?.focus());
    } catch (cause) {
      reportWriteError(cause, '자료집 공개를 중지하지 못했습니다. 입력한 내용은 유지됩니다.');
    }
  }

  const writeError = (
    <>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {conflict && (
        <Button variant="contained" color="secondary" onClick={() => window.location.reload()}>
          편집을 버리고 저장된 자료집 다시 열기
        </Button>
      )}
    </>
  );

  return (
    <div className="max-w-6xl space-y-5">
      <AdminPanel className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Chip color={published ? 'success' : 'filledGray'}>{published ? '발행됨' : '초안'}</Chip>
            <span className="text-xs">
              {published ? '저장하면 공개 자료집에 바로 반영됩니다.' : '미리보기에서 발행할 수 있습니다.'}
            </span>
            {published && (
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">/guides/{slug}</code>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="contained"
              color="secondary"
              size="sm"
              disabled={busy}
              onClick={() => setPreview(current => !current)}
            >
              {preview ? '편집으로 돌아가기' : '미리보기'}
            </Button>
            {!preview && (
              <Button
                type="button"
                variant="contained"
                color="primary"
                size="sm"
                disabled={busy || !canSave}
                onClick={() => void submit(false)}
              >
                {saving ? '저장 중' : published ? '변경 내용 저장' : '초안 저장'}
              </Button>
            )}
            {preview && !published && (
              <Button
                type="button"
                variant="contained"
                color="primary"
                size="sm"
                disabled={busy || !canSave || !previewItems.length}
                onClick={() => setConfirmingPublish(true)}
              >
                {saving ? '발행 중' : '자료집 발행'}
              </Button>
            )}
            {published && (
              <Button
                type="button"
                variant="text"
                color="danger"
                size="sm"
                disabled={busy}
                onClick={() => {
                  clearFeedback();
                  setConfirmingUnpublish(true);
                }}
              >
                공개 중지
              </Button>
            )}
          </div>
        </div>
        {preview ? (
          <section className="space-y-4 border-t border-border pt-4" aria-label="공개 자료집 미리보기">
            <h2 className="break-words text-2xl font-bold text-foreground">{title || '제목 없음'}</h2>
            <p className="break-words whitespace-pre-wrap text-sm text-muted-foreground">{introduction}</p>
            {previewItems.length ? (
              <ol className="divide-y divide-border">
                {previewItems.map(({ screenshot, reason }) => (
                  <li key={screenshot.id} className="grid min-w-0 gap-3 py-4 sm:grid-cols-2">
                    <div className="min-w-0 break-words">
                      <p className="text-xs text-muted-foreground">{screenshot.productName}</p>
                      <h3 className="text-base font-semibold text-foreground">
                        {screenshot.title || screenshot.imageAlt}
                      </h3>
                      <p className="mt-2 whitespace-pre-wrap text-sm text-foreground">{reason}</p>
                    </div>
                    <img
                      className="max-h-72 max-w-full rounded-lg border border-border bg-muted object-contain"
                      src={screenshot.imageUrl}
                      alt={screenshot.imageAlt}
                    />
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">현재 공개할 수 있는 화면이 없습니다.</p>
            )}
            {previewItems.length !== items.length && (
              <p className="text-xs text-warning">공개할 수 없는 화면은 미리보기에서 제외됩니다.</p>
            )}
          </section>
        ) : (
          <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
            <AdminField label="제목">
              <AdminInput
                value={title}
                maxLength={120}
                readOnly={busy}
                onChange={event => setTitle(event.currentTarget.value)}
              />
            </AdminField>
            <AdminField label="주소" help="영문 소문자·숫자·하이픈 (최초 저장 후 변경 불가)">
              <AdminInput
                placeholder="signup-examples"
                leadingText="/guides/"
                className="font-mono"
                value={slug}
                maxLength={80}
                readOnly={revision !== 0 || busy}
                onChange={event => setSlug(event.currentTarget.value)}
              />
            </AdminField>
            <AdminField label="소개" className="sm:col-span-2">
              <AdminTextarea
                value={introduction}
                maxLength={2000}
                rows={3}
                readOnly={busy}
                onChange={event => setIntroduction(event.currentTarget.value)}
              />
            </AdminField>
          </div>
        )}
        {notice && (
          <output ref={statusMessage} className="block text-sm text-success" tabIndex={-1}>
            {notice}
          </output>
        )}
        {!confirmingUnpublish && writeError}
      </AdminPanel>
      <AdminConfirmDialog
        opened={confirmingPublish}
        title="자료집을 발행할까요?"
        confirmLabel="자료집 발행"
        tone="primary"
        pending={saving}
        onCancel={() => setConfirmingPublish(false)}
        onConfirm={() => {
          setConfirmingPublish(false);
          void submit(true);
        }}
      >
        <p>
          발행하면 공개 자료집 목록과 <code>/guides/{slug}</code> 주소에 바로 공개됩니다. 공개를 중지하면 다시 숨길 수
          있습니다.
        </p>
      </AdminConfirmDialog>
      <AdminModal
        opened={confirmingUnpublish}
        title="자료집 공개 중지"
        maxWidth="max-w-md"
        onClose={() => {
          if (!unpublishing) setConfirmingUnpublish(false);
        }}
      >
        <div className="space-y-4 text-sm text-muted-foreground">
          <p>공개 목록과 상세에서 자료집을 숨깁니다. 저장된 내용은 유지되며 같은 주소로 다시 발행할 수 있습니다.</p>
          {confirmingUnpublish && writeError}
          <AdminActions className="pt-2">
            <Button
              type="button"
              variant="contained"
              color="secondary"
              size="sm"
              disabled={unpublishing}
              onClick={() => setConfirmingUnpublish(false)}
            >
              취소
            </Button>
            <Button
              type="button"
              color="danger"
              size="sm"
              disabled={busy || conflict}
              onClick={() => void stopPublishing()}
            >
              {unpublishing ? '공개 중지 중' : '공개 중지'}
            </Button>
          </AdminActions>
        </div>
      </AdminModal>
      {!preview && (
        <div className="grid max-w-6xl items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <AdminPanel className="min-w-0">
            <AdminSectionHeader title={`선택한 화면 (${items.length}/${itemLimit})`} />
            <AdminSectionBody>
              {!items.length && (
                <AdminEmptyState
                  size="sm"
                  title="선택한 화면이 없습니다."
                  description="화면 검색어로 공개 화면을 찾아 추가해 주세요."
                />
              )}
              {items.length > 0 && (
                <ol className="divide-y divide-border">
                  {items.map((item, index) => {
                    const { screenshot } = item;
                    const label = screenshot?.title || screenshot?.imageAlt || item.screenshotId;
                    return (
                      <li key={item.screenshotId} className="flex gap-3.5 py-4 first:pt-0 last:pb-0">
                        {screenshot && (
                          <img
                            className="h-40 w-28 shrink-0 rounded-lg border border-border bg-muted object-contain"
                            src={screenshot.imageUrl}
                            alt={screenshot.imageAlt}
                            loading="lazy"
                          />
                        )}
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="break-words text-sm font-semibold text-foreground">
                                {index + 1}. {label}
                              </p>
                              {screenshot && (
                                <p className="break-words text-xs text-muted-foreground">{screenshot.productName}</p>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-0.5">
                              <Button
                                type="button"
                                variant="text"
                                color="secondary"
                                size="sm"
                                aria-label={`${label} 위로 이동`}
                                title="위로 이동"
                                disabled={busy || index === 0}
                                onClick={() => move(index, -1)}
                              >
                                <ArrowUp size={15} aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                variant="text"
                                color="secondary"
                                size="sm"
                                aria-label={`${label} 아래로 이동`}
                                title="아래로 이동"
                                disabled={busy || index === items.length - 1}
                                onClick={() => move(index, 1)}
                              >
                                <ArrowDown size={15} aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                variant="text"
                                color="danger"
                                size="sm"
                                aria-label={`${label} 제외`}
                                disabled={busy}
                                onClick={() =>
                                  setItems(current =>
                                    current.filter(candidate => candidate.screenshotId !== item.screenshotId)
                                  )
                                }
                              >
                                제외
                              </Button>
                            </div>
                          </div>
                          {!screenshot && (
                            <p className="rounded-lg border border-warning-border bg-warning-subtle px-3 py-2 text-xs text-warning">
                              삭제됐거나 비공개 상태입니다. 공개 자료집에서 제외됩니다.
                            </p>
                          )}
                          {screenshot && screenshot.imageRevision !== item.imageRevision && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning-border bg-warning-subtle px-3 py-2">
                              <p className="text-xs text-warning">
                                이미지가 교체됐습니다. 최신 화면을 확인할 때까지 공개 자료집에서 제외됩니다.
                              </p>
                              <Button
                                type="button"
                                variant="contained"
                                color="secondary"
                                size="sm"
                                disabled={busy}
                                onClick={() =>
                                  patchItem(item.screenshotId, { imageRevision: screenshot.imageRevision })
                                }
                              >
                                최신 화면 확인
                              </Button>
                            </div>
                          )}
                          <AdminField label={`${index + 1}번 화면 선정 이유`}>
                            <AdminTextarea
                              maxLength={1000}
                              rows={2}
                              readOnly={busy}
                              value={item.reason}
                              onChange={event => patchItem(item.screenshotId, { reason: event.currentTarget.value })}
                            />
                          </AdminField>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </AdminSectionBody>
          </AdminPanel>
          <AdminPanel className="min-w-0 xl:sticky xl:top-5">
            <AdminSectionHeader title="공개 화면 찾기" />
            <AdminSectionBody>
              <VisualGuideScreenshotPicker
                selected={new Set(items.map(item => item.screenshotId))}
                full={items.length >= itemLimit}
                disabled={busy}
                onSelect={add}
              />
            </AdminSectionBody>
          </AdminPanel>
        </div>
      )}
      {leaveGuard}
    </div>
  );
}
