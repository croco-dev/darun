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
  AdminConfirmDialog,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminModal,
  AdminPanel,
  AdminTextarea,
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
      <AdminPanel className="space-y-3 p-4 sm:p-6">
        <p role="alert">자료집을 불러오지 못했습니다.</p>
        <Button variant="contained" color="secondary" onClick={() => void refetch()}>
          다시 불러오기
        </Button>
      </AdminPanel>
    );
  }
  if (!data?.adminVisualGuide) return <p>자료집을 찾을 수 없습니다.</p>;
  return <GuideForm key={slug} guide={data.adminVisualGuide} />;
}

function GuideForm({ guide }: { guide?: Guide }) {
  const router = useRouter();
  const [save, { loading: saving }] = useMutation(SaveVisualGuideEditorDocument);
  const [unpublish, { loading: unpublishing }] = useMutation(UnpublishVisualGuideEditorDocument);
  const busy = saving || unpublishing;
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
      if (publish) {
        setPublished(true);
        setPreview(false);
      }
      setNotice(publish ? '자료집을 발행했습니다.' : '자료집을 저장했습니다.');
      if (!guide) router.replace(`/visual-guides/${slug}`);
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
    <div className="space-y-4">
      <AdminPanel className="max-w-4xl space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Chip color={published ? 'success' : 'filledGray'}>{published ? '발행됨' : '초안'}</Chip>
          <span>
            {published ? '변경 내용을 저장하면 공개 자료집에 바로 반영됩니다.' : '미리보기에서 발행할 수 있습니다.'}
          </span>
        </div>
        {published && (
          <p className="break-words text-sm">
            공개 주소 경로 <code>/guides/{slug}</code>
          </p>
        )}
        {preview ? (
          <section className="space-y-4" aria-label="공개 자료집 미리보기">
            <h2 className="break-words text-2xl font-bold">{title || '제목 없음'}</h2>
            <p className="break-words whitespace-pre-wrap">{introduction}</p>
            {previewItems.length ? (
              <ol className="divide-y divide-border">
                {previewItems.map(({ screenshot, reason }) => (
                  <li key={screenshot.id} className="grid min-w-0 gap-3 py-4 sm:grid-cols-2">
                    <div className="min-w-0 break-words">
                      <p className="text-sm text-muted-foreground">{screenshot.productName}</p>
                      <h3 className="text-lg font-semibold">{screenshot.title || screenshot.imageAlt}</h3>
                      <p className="mt-2 whitespace-pre-wrap">{reason}</p>
                    </div>
                    <img
                      className="max-h-72 max-w-full rounded object-contain"
                      src={screenshot.imageUrl}
                      alt={screenshot.imageAlt}
                    />
                  </li>
                ))}
              </ol>
            ) : (
              <p>현재 공개할 수 있는 화면이 없습니다.</p>
            )}
            {previewItems.length !== items.length && <p>공개할 수 없는 화면은 미리보기에서 제외됩니다.</p>}
          </section>
        ) : (
          <>
            <AdminField label="제목">
              <AdminInput
                value={title}
                maxLength={120}
                readOnly={busy}
                onChange={event => setTitle(event.currentTarget.value)}
              />
            </AdminField>
            <AdminField label="주소" help="영문 소문자, 숫자, 하이픈. 처음 저장한 뒤에는 주소를 바꿀 수 없습니다.">
              <AdminInput
                placeholder="signup-examples"
                value={slug}
                maxLength={80}
                readOnly={revision !== 0 || busy}
                onChange={event => setSlug(event.currentTarget.value)}
              />
            </AdminField>
            <AdminField label="소개">
              <AdminTextarea
                value={introduction}
                maxLength={2000}
                rows={3}
                readOnly={busy}
                onChange={event => setIntroduction(event.currentTarget.value)}
              />
            </AdminField>
          </>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="contained" color="secondary" disabled={busy} onClick={() => setPreview(current => !current)}>
            {preview ? '편집으로 돌아가기' : '미리보기'}
          </Button>
          {!preview && (
            <Button variant="contained" disabled={busy || !canSave} onClick={() => void submit(false)}>
              {saving ? '저장 중' : published ? '변경 내용 저장' : '초안 저장'}
            </Button>
          )}
          {preview && !published && (
            <Button
              variant="contained"
              disabled={busy || !canSave || !previewItems.length}
              onClick={() => setConfirmingPublish(true)}
            >
              {saving ? '발행 중' : '자료집 발행'}
            </Button>
          )}
          {published && (
            <Button
              variant="text"
              color="danger"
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
        onClose={() => {
          if (!unpublishing) setConfirmingUnpublish(false);
        }}
      >
        <div className="space-y-4">
          <p>공개 목록과 상세에서 자료집을 숨깁니다. 저장된 내용은 유지되며 같은 주소로 다시 발행할 수 있습니다.</p>
          {confirmingUnpublish && writeError}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="base"
              color="secondary"
              disabled={unpublishing}
              onClick={() => setConfirmingUnpublish(false)}
            >
              취소
            </Button>
            <Button variant="contained" disabled={busy || conflict} onClick={() => void stopPublishing()}>
              {unpublishing ? '공개 중지 중' : '공개 중지'}
            </Button>
          </div>
        </div>
      </AdminModal>
      {!preview && (
        <div className="grid items-start gap-4 2xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
          <AdminPanel className="min-w-0 space-y-4 p-4 sm:p-6">
            <h2 className="text-lg font-semibold">
              선택한 화면 ({items.length}/{itemLimit})
            </h2>
            {!items.length && <p>공개 화면을 검색해 자료집에 추가하세요.</p>}
            <ol className="divide-y divide-border">
              {items.map((item, index) => {
                const { screenshot } = item;
                const label = screenshot?.title || screenshot?.imageAlt || item.screenshotId;
                return (
                  <li key={item.screenshotId} className="flex gap-3 py-4">
                    {screenshot && (
                      <img
                        className="h-40 w-28 shrink-0 rounded-lg border border-border bg-muted object-contain"
                        src={screenshot.imageUrl}
                        alt={screenshot.imageAlt}
                        loading="lazy"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="break-words font-semibold">
                        {index + 1}. {label}
                      </p>
                      {screenshot && (
                        <p className="break-words text-sm text-muted-foreground">{screenshot.productName}</p>
                      )}
                      {!screenshot && <p>삭제됐거나 비공개 상태입니다. 공개 자료집에서 제외됩니다.</p>}
                      {screenshot && screenshot.imageRevision !== item.imageRevision && (
                        <div className="space-y-2">
                          <p>
                            이미지가 교체됐습니다. 최신 화면과 선정 이유를 확인할 때까지 공개 자료집에서 제외됩니다.
                          </p>
                          <Button
                            variant="contained"
                            color="secondary"
                            disabled={busy}
                            onClick={() => patchItem(item.screenshotId, { imageRevision: screenshot.imageRevision })}
                          >
                            최신 화면 확인
                          </Button>
                        </div>
                      )}
                      <AdminField label={`${index + 1}번 화면 선정 이유`}>
                        <AdminTextarea
                          maxLength={1000}
                          rows={3}
                          readOnly={busy}
                          value={item.reason}
                          onChange={event => patchItem(item.screenshotId, { reason: event.currentTarget.value })}
                        />
                      </AdminField>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="text"
                          color="secondary"
                          size="sm"
                          aria-label={`${label} 위로 이동`}
                          title="위로 이동"
                          disabled={busy || index === 0}
                          onClick={() => move(index, -1)}
                        >
                          <ArrowUp size={16} aria-hidden="true" />
                        </Button>
                        <Button
                          variant="text"
                          color="secondary"
                          size="sm"
                          aria-label={`${label} 아래로 이동`}
                          title="아래로 이동"
                          disabled={busy || index === items.length - 1}
                          onClick={() => move(index, 1)}
                        >
                          <ArrowDown size={16} aria-hidden="true" />
                        </Button>
                        <Button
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
                  </li>
                );
              })}
            </ol>
          </AdminPanel>
          <AdminPanel className="min-w-0 p-4 sm:p-6">
            <VisualGuideScreenshotPicker
              selected={new Set(items.map(item => item.screenshotId))}
              full={items.length >= itemLimit}
              disabled={busy}
              onSelect={add}
            />
          </AdminPanel>
        </div>
      )}
    </div>
  );
}
