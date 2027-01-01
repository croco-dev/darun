'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import { getProductInfoLengthError } from '@darun/products-domain/info';
import {
  ProductTranslationReviewOnAdminDocument,
  RemoveProductTranslationOverrideOnAdminDocument,
  SaveProductTranslationOverrideOnAdminDocument,
  type ProductTranslationReviewOnAdminQuery,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminConfirmDialog, AdminField, AdminModal, AdminTextarea, useDiscardConfirmation } from '@darun/ui-admin';
import { useEffect, useId, useRef, useState } from 'react';
import { useRefreshTranslationFreshness } from './useRefreshTranslationFreshness';

gql`
  query ProductTranslationReviewOnAdmin($productId: String!) {
    adminProductTranslationReview(productId: $productId) {
      field
      source
      sourceHash
      sourceRevision
      machineValue
      machineStatus
      manualValue
      manualStatus
      revision
      publishedValue
      publishedOrigin
      fallbackReason
    }
  }
  mutation SaveProductTranslationOverrideOnAdmin($input: SaveAdminProductTranslationOverrideInput!) {
    saveAdminProductTranslationOverride(input: $input)
  }
  mutation RemoveProductTranslationOverrideOnAdmin($input: AdminProductTranslationOverrideInput!) {
    removeAdminProductTranslationOverride(input: $input)
  }
`;

const fieldNames: Record<string, string> = { name: '이름', summary: '요약', description: '본문' };
const versionNames: Record<string, string> = { missing: '없음', current: '현재 원문 기준', stale: '이전 원문 기준' };
const originNames: Record<string, string> = { source: '한국어 원문', machine: '자동 번역', manual: '수동 교정' };
const fallbackReasons: Record<string, string> = {
  empty_source: '입력된 원문이 없습니다.',
  stale_machine: '현재 원문에 맞는 번역이 없습니다.',
  missing_machine: '저장된 자동 번역이 없습니다.',
};

type ReviewField = ProductTranslationReviewOnAdminQuery['adminProductTranslationReview'][number];
type Draft = Pick<ReviewField, 'field' | 'sourceHash' | 'sourceRevision' | 'revision'> & {
  initialValue: string;
  value: string;
};

export function ProductTranslationReview({ productId }: { productId: string }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const [notification, setNotification] = useState<{ kind: 'success' | 'error' | 'conflict'; message: string }>();
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<ReviewField>();
  const editorId = useId();
  const editor = useRef<HTMLTextAreaElement>(null);
  const activeField = draft?.field;
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(
    draft !== undefined && draft.value !== draft.initialValue
  );
  useEffect(() => {
    if (open && activeField) editor.current?.focus();
  }, [open, activeField]);
  const query = useQuery(ProductTranslationReviewOnAdminDocument, {
    variables: { productId },
    skip: !open,
    fetchPolicy: 'no-cache',
    context: { queryDeduplication: false },
  });
  const [saveOverride] = useMutation(SaveProductTranslationOverrideOnAdminDocument);
  const [removeOverride] = useMutation(RemoveProductTranslationOverrideOnAdminDocument);
  const refreshTranslation = useRefreshTranslationFreshness();

  async function update(field: ReviewField, edit?: Draft) {
    const input = {
      productId,
      field: field.field,
      sourceHash: edit?.sourceHash ?? field.sourceHash,
      sourceRevision: edit?.sourceRevision ?? field.sourceRevision,
      expectedRevision: edit ? edit.revision : field.revision,
    };
    setBusy(true);
    setNotification(undefined);
    try {
      if (edit) {
        const result = await saveOverride({ variables: { input: { ...input, value: edit.value } } });
        if (!result.data?.saveAdminProductTranslationOverride) throw new Error();
      } else {
        const result = await removeOverride({ variables: { input } });
        if (!result.data?.removeAdminProductTranslationOverride) throw new Error();
      }
      setDraft(undefined);
      setNotification({
        kind: 'success',
        message: edit ? '교정본을 저장했습니다.' : '수동 교정을 해제했습니다.',
      });
      refreshTranslation({ productId });
    } catch (error) {
      const code = CombinedGraphQLErrors.is(error) ? error.errors[0]?.extensions?.['code'] : undefined;
      if (code === 'PRODUCT_TRANSLATION_OVERRIDE_STALE') {
        setNotification({ kind: 'conflict', message: '원문이나 교정본이 바뀌었습니다. 최신 내용을 확인해 주세요.' });
      } else {
        setNotification({
          kind: 'error',
          message:
            code === 'BAD_USER_INPUT'
              ? '번역문을 입력하고 원문의 본문 서식과 링크를 유지해 주세요.'
              : '변경을 저장하지 못했습니다.',
        });
      }
    } finally {
      setBusy(false);
    }
  }

  const refresh = async () => {
    try {
      await query.observable.reobserve();
      setNotification(current => (current?.kind === 'conflict' ? undefined : current));
    } catch {
      // The query reports the read failure without replacing the draft.
    }
  };

  return (
    <>
      <button
        type="button"
        className="inline-flex min-h-10 cursor-pointer items-center text-xs text-muted-foreground hover:text-foreground xl:min-h-6"
        onClick={() => setOpen(true)}
      >
        영어 번역 확인 및 교정
      </button>
      <AdminModal opened={open} onClose={() => setOpen(false)} title="영어 번역 확인 및 교정" maxWidth="max-w-4xl">
        {open && (
          <div className="space-y-4">
            <Button
              type="button"
              variant="contained"
              color="secondary"
              size="sm"
              disabled={busy || query.loading}
              onClick={refresh}
            >
              최신 번역 불러오기
            </Button>
            {query.loading && (
              <p role="status" className="text-sm text-muted-foreground">
                번역을 불러오는 중입니다.
              </p>
            )}
            {query.error && (
              <p role="alert" className="text-sm text-destructive">
                번역을 불러오지 못했습니다.
              </p>
            )}
            {query.data?.adminProductTranslationReview[0]?.publishedOrigin === null && (
              <p className="rounded-lg bg-muted px-3.5 py-2.5 text-xs text-muted-foreground">
                현재 공개된 영어 페이지가 없습니다.
              </p>
            )}
            {notification && (
              <p
                role={notification.kind === 'success' ? 'status' : 'alert'}
                className={`text-sm ${
                  notification.kind === 'success'
                    ? 'text-success'
                    : notification.kind === 'conflict'
                      ? 'text-warning'
                      : 'text-destructive'
                }`}
              >
                {notification.message}
              </p>
            )}
            {query.data?.adminProductTranslationReview.map(field => {
              const label = fieldNames[field.field] ?? field.field;
              const edit = draft?.field === field.field ? draft : undefined;
              const outdated =
                edit &&
                (edit.sourceHash !== field.sourceHash ||
                  edit.sourceRevision !== field.sourceRevision ||
                  edit.revision !== field.revision);
              const lengthError =
                edit && (field.field === 'name' || field.field === 'summary')
                  ? getProductInfoLengthError(field.field, edit.value.trim())
                  : null;
              const disabled = busy || query.loading || Boolean(query.error);
              return (
                <section key={field.field} aria-label={label} className="space-y-3 rounded-xl border border-border p-4">
                  <h3 className="text-sm font-semibold text-foreground">{label}</h3>
                  <dl className="grid min-w-0 gap-2.5 text-sm md:grid-cols-2">
                    <div className="min-w-0 rounded-lg bg-muted/60 p-3">
                      <dt className="text-xs font-medium text-muted-foreground">한국어 원문</dt>
                      <dd className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all text-foreground">
                        {field.source || '없음'}
                      </dd>
                    </div>
                    <div className="min-w-0 rounded-lg bg-muted/60 p-3">
                      <dt className="text-xs font-medium text-muted-foreground">
                        자동 번역{field.machineValue ? ` · ${versionNames[field.machineStatus]}` : ''}
                      </dt>
                      <dd className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all text-foreground">
                        {field.machineValue || '없음'}
                      </dd>
                    </div>
                    <div className="min-w-0 rounded-lg bg-muted/60 p-3">
                      <dt className="text-xs font-medium text-muted-foreground">
                        수동 교정{field.manualValue ? ` · ${versionNames[field.manualStatus]}` : ''}
                      </dt>
                      <dd className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all text-foreground">
                        {field.manualValue || '없음'}
                      </dd>
                    </div>
                    {field.publishedOrigin && (
                      <div className="min-w-0 rounded-lg border border-border bg-background p-3">
                        <dt className="text-xs font-medium text-muted-foreground">
                          영어 페이지 적용값 · {originNames[field.publishedOrigin]}
                        </dt>
                        <dd className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all text-foreground">
                          {field.publishedValue || '없음'}
                        </dd>
                        {field.fallbackReason && (
                          <dd className="mt-1 text-xs text-warning">{fallbackReasons[field.fallbackReason]}</dd>
                        )}
                      </div>
                    )}
                  </dl>
                  {edit ? (
                    <form
                      className="space-y-3 border-t border-border pt-3"
                      onSubmit={event => {
                        event.preventDefault();
                        void update(field, edit);
                      }}
                    >
                      <AdminField
                        label={`${label} 영어 교정문`}
                        htmlFor={editorId}
                        help={field.field === 'description' ? '원문의 본문 서식과 링크를 유지해 주세요.' : undefined}
                        error={lengthError}
                      >
                        <AdminTextarea
                          ref={editor}
                          id={editorId}
                          rows={field.field === 'description' ? 7 : 2}
                          maxLength={100_000}
                          disabled={busy}
                          value={edit.value}
                          onChange={event => setDraft({ ...edit, value: event.target.value })}
                        />
                      </AdminField>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="submit"
                          size="sm"
                          disabled={
                            disabled ||
                            Boolean(outdated || lengthError) ||
                            notification?.kind === 'conflict' ||
                            !edit.value.trim()
                          }
                        >
                          교정 저장
                        </Button>
                        {outdated && (
                          <Button
                            type="button"
                            variant="contained"
                            color="secondary"
                            size="sm"
                            disabled={disabled}
                            onClick={() => {
                              setDraft({
                                ...edit,
                                sourceHash: field.sourceHash,
                                sourceRevision: field.sourceRevision,
                                revision: field.revision,
                              });
                              setNotification(undefined);
                            }}
                          >
                            최신 원문과 교정본 확인 완료
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="text"
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            confirmDiscard(() => {
                              setDraft(undefined);
                              setNotification(undefined);
                            })
                          }
                        >
                          편집 취소
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="contained"
                        color="secondary"
                        disabled={disabled || Boolean(draft) || !field.source.trim()}
                        onClick={() => {
                          const initialValue = field.manualValue ?? field.machineValue ?? field.source;
                          setNotification(undefined);
                          setDraft({
                            field: field.field,
                            sourceHash: field.sourceHash,
                            sourceRevision: field.sourceRevision,
                            revision: field.revision,
                            initialValue,
                            value: initialValue,
                          });
                        }}
                      >
                        {label} 교정하기
                      </Button>
                      {field.manualValue && (
                        <Button
                          type="button"
                          size="sm"
                          variant="text"
                          disabled={disabled || Boolean(draft)}
                          onClick={() => setRemoving(field)}
                        >
                          {label} 수동 교정 해제
                        </Button>
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </AdminModal>
      <AdminConfirmDialog
        opened={Boolean(removing)}
        title={`${removing ? (fieldNames[removing.field] ?? removing.field) : ''} 수동 교정을 해제할까요?`}
        confirmLabel="교정 해제"
        pending={busy}
        onCancel={() => setRemoving(undefined)}
        onConfirm={() => {
          if (!removing) return;
          setRemoving(undefined);
          void update(removing);
        }}
      >
        <p>
          {removing?.machineStatus === 'current'
            ? '공개 영어 페이지에 자동 번역이 나오고, 아래 교정본은 삭제됩니다.'
            : '현재 원문에 맞는 자동 번역이 없어 공개 영어 페이지에 한국어 원문이 나오고, 아래 교정본은 삭제됩니다.'}
        </p>
        <blockquote className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-surface-100 p-3 text-dark-800 [overflow-wrap:anywhere]">
          {removing?.manualValue}
        </blockquote>
      </AdminConfirmDialog>
      {discardGuard}
    </>
  );
}
