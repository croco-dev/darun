'use client';

import { gql } from '@apollo/client';
import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import { markUpPlainProductDescription } from '@darun/products-domain/info';
import {
  AdminProductContentDraftStateDocument,
  DiscardProductContentDraftDocument,
  ImportProductContentCandidateDocument,
  PublishProductContentDraftDocument,
  SaveProductContentDraftDocument,
  type AdminProductContentDraftStateQuery,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import {
  AdminActions,
  AdminConfirmDialog,
  AdminField,
  AdminInput,
  AdminTextarea,
  Editor,
  getEditorTableError,
} from '@darun/ui-admin';
import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { normalizeProductDescriptionDraft } from './EditProductDescription/useEditProductDescription';
import { SavedProductDescription } from './ProductDescription/ProductDescription';
import { beginProductDescriptionSave } from './ProductDescription/useSavedProductDescription';

gql(`
  query AdminProductContentDraftState($slug: String!) {
    adminProductContentDraft(slug: $slug) {
      productId enabled revision
      current { name summary description usageConditionsHtml }
      draft { draftVersion baseRevision name summary description usageConditionsHtml usageConditionsChanged }
    }
  }
  mutation SaveProductContentDraft($input: SaveAdminProductContentDraftInput!) {
    saveAdminProductContentDraft(input: $input) {
      draftVersion baseRevision name summary description usageConditionsHtml usageConditionsChanged
    }
  }
  mutation ImportProductContentCandidate($input: ImportAdminProductContentCandidateInput!) {
    importAdminProductContentCandidate(input: $input) {
      draftVersion baseRevision name summary description usageConditionsHtml usageConditionsChanged
    }
  }
  mutation DiscardProductContentDraft($input: AdminProductContentDraftTargetInput!) {
    discardAdminProductContentDraft(input: $input)
  }
  mutation PublishProductContentDraft($input: AdminProductContentDraftRevisionInput!) {
    publishAdminProductContentDraft(input: $input) {
      id slug name summary description previousNames
    }
  }
`);

type DraftState = NonNullable<AdminProductContentDraftStateQuery['adminProductContentDraft']>;
type Content = Pick<DraftState['current'], 'name' | 'summary' | 'description'>;
type SavedDraft = NonNullable<DraftState['draft']>;

function fields({ name, summary, description }: Content): Content {
  return { name, summary, description: description ?? null };
}

function draftTarget(state: DraftState) {
  return { productId: state.productId, expectedDraftVersion: state.draft?.draftVersion ?? null };
}

export function useProductContentDraft(slug: string) {
  const client = useApolloClient();
  const query = useQuery(AdminProductContentDraftStateDocument, {
    variables: { slug },
    fetchPolicy: 'cache-and-network',
  });
  const [importCandidate] = useMutation(ImportProductContentCandidateDocument);
  const state = query.data?.adminProductContentDraft;
  function updateDraft(draft: SavedDraft | null) {
    if (state)
      client.writeQuery({
        query: AdminProductContentDraftStateDocument,
        variables: { slug },
        data: {
          adminProductContentDraft: { ...state, draft },
        },
      });
  }
  return {
    ...query,
    state,
    updateDraft,
    async importCandidate(jobId: string) {
      if (!state?.enabled) throw new Error('상품의 수정본을 먼저 확인해 주세요.');
      const result = await importCandidate({
        variables: { input: { ...draftTarget(state), expectedRevision: state.revision, jobId } },
      });
      const draft = result.data?.importAdminProductContentCandidate;
      if (!draft) throw new Error('수정본에 후보를 가져오지 못했습니다.');
      updateDraft(draft);
    },
  };
}

export function ProductContentDraftEditor({
  state,
  slug,
  onDraft,
  onReload,
  onBusy,
  onPublished,
  unsavedRef,
}: {
  state: DraftState;
  slug: string;
  onDraft: (draft: SavedDraft | null) => void;
  onReload: () => Promise<DraftState | null>;
  onBusy: (busy: boolean) => void;
  onPublished: (productId: string) => void;
  unsavedRef?: Ref<() => boolean>;
}) {
  const client = useApolloClient();
  const [loaded, setLoaded] = useState(state);
  const [input, setInput] = useState(() => fields(state.draft ?? state.current));
  const [saveDraft] = useMutation(SaveProductContentDraftDocument);
  const [discardDraft] = useMutation(DiscardProductContentDraftDocument);
  const [publishDraft] = useMutation(PublishProductContentDraftDocument);
  const [reviewing, setReviewing] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [rebasing, setRebasing] = useState(false);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [hasPendingFields, setHasPendingFields] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const draft = loaded.draft;
  const saved = draft ?? loaded.current;
  const dirty =
    saved.name !== input.name || saved.summary !== input.summary || (saved.description ?? null) !== input.description;
  useImperativeHandle(unsavedRef, () => () => dirty);
  const stale = Boolean(draft && draft.baseRevision !== loaded.revision);
  const disabled = pending || uploading;

  async function run(action: () => Promise<void>) {
    if (submitting.current || uploading) return;
    submitting.current = true;
    setPending(true);
    onBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '수정본을 처리하지 못했습니다.');
    } finally {
      submitting.current = false;
      setPending(false);
      onBusy(false);
    }
  }

  async function save() {
    const tableError = getEditorTableError(input.description ?? '');
    if (tableError) throw new Error(tableError);
    const description = input.description === null ? null : normalizeProductDescriptionDraft(input.description);
    const result = await saveDraft({
      variables: {
        input: {
          ...draftTarget(loaded),
          expectedRevision: loaded.revision,
          name: input.name.trim(),
          summary: input.summary.trim(),
          description,
        },
      },
    });
    const next = result.data?.saveAdminProductContentDraft;
    if (!next) throw new Error('수정본을 저장하지 못했습니다.');
    setLoaded({ ...loaded, draft: next });
    setInput(fields(next));
    onDraft(next);
    setRebasing(false);
    setMessage('수정본을 저장했습니다.');
  }

  async function reload() {
    const next = await onReload();
    if (!next?.enabled) throw new Error('최신 상품을 불러오지 못했습니다.');
    setLoaded(next);
    setReviewing(false);
    setConfirmDiscard(false);
    setRebasing(true);
    setMessage('최신 내용을 불러왔습니다. 입력한 내용과 저장된 내용을 비교해 주세요.');
  }

  async function discard() {
    const result = await discardDraft({ variables: { input: draftTarget(loaded) } });
    if (!result.data?.discardAdminProductContentDraft) throw new Error('수정본을 폐기하지 못했습니다.');
    onDraft(null);
    setLoaded({ ...loaded, draft: null });
    setInput(fields(loaded.current));
    setConfirmDiscard(false);
    setRebasing(false);
    setMessage('수정본을 폐기했습니다.');
  }

  async function publish() {
    const confirmSave = beginProductDescriptionSave(client, slug);
    const result = await publishDraft({
      variables: { input: { ...draftTarget(loaded), expectedRevision: loaded.revision } },
    });
    const product = result.data?.publishAdminProductContentDraft;
    if (!product) throw new Error('수정본을 공개하지 못했습니다.');
    confirmSave(product);
    onDraft(null);
    onPublished(product.id);
  }

  return (
    <form
      onSubmit={event => {
        event.preventDefault();
        if (!reviewing && !hasPendingFields && (!stale || rebasing)) void run(save);
      }}
      className="space-y-4"
    >
      {stale && (
        <p role="alert" className="text-sm text-warning">
          공개 내용이 바뀌었습니다. 현재 공개본을 확인하고 수정본을 다시 저장해 주세요.
        </p>
      )}
      {draft?.usageConditionsChanged && (
        <p role="alert" className="text-sm text-warning">
          사용 조건이 바뀌었습니다. 최신 조건으로 생성한 후보를 수정본에 가져온 뒤 공개할 수 있습니다.
        </p>
      )}
      {reviewing || rebasing ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <ContentPreview title="현재 공개본" content={loaded.current} />
          <ContentPreview
            title={reviewing ? '공개할 수정본' : '내가 입력한 내용'}
            content={reviewing ? saved : { ...input, usageConditionsHtml: saved.usageConditionsHtml }}
          />
          {rebasing && draft && <ContentPreview title="서버에 저장된 수정본" content={draft} />}
        </div>
      ) : null}
      {!reviewing && (
        <>
          <AdminField label="서비스 이름">
            <AdminInput
              required
              value={input.name}
              disabled={disabled}
              onChange={event => setInput({ ...input, name: event.currentTarget.value })}
            />
          </AdminField>
          <AdminField label="서비스 요약">
            <AdminTextarea
              value={input.summary}
              disabled={disabled}
              onChange={event => setInput({ ...input, summary: event.currentTarget.value })}
            />
          </AdminField>
          <fieldset className="min-w-0" disabled={pending}>
            <legend className="mb-1 text-sm font-medium">서비스 본문</legend>
            <Editor
              descriptionSections
              value={markUpPlainProductDescription(input.description ?? '')}
              disabled={pending}
              editable={!pending}
              onChange={description => setInput(values => ({ ...values, description }))}
              onImageUploadingChange={value => {
                setUploading(value);
                onBusy(value);
              }}
              onPendingFieldsChange={setHasPendingFields}
            />
          </fieldset>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error} 입력한 내용은 유지됩니다.
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
      {hasPendingFields && !uploading && (
        <p role="status" className="text-sm text-muted-foreground">
          본문에서 편집 중인 링크나 이미지 내용을 적용하거나 취소하면 저장하고 검토할 수 있습니다.
        </p>
      )}
      <AdminConfirmDialog
        opened={confirmDiscard}
        title="수정본을 폐기할까요?"
        confirmLabel="수정본 폐기"
        cancelLabel="계속 수정"
        onConfirm={() => {
          setConfirmDiscard(false);
          void run(discard);
        }}
        onCancel={() => setConfirmDiscard(false)}
      >
        <p>저장된 수정본과 이 창에서 입력한 내용이 모두 지워지고 되돌릴 수 없습니다. 현재 공개본은 바뀌지 않습니다.</p>
      </AdminConfirmDialog>
      <AdminActions>
        {reviewing ? (
          <>
            <Button type="button" variant="base" disabled={disabled} onClick={() => setReviewing(false)}>
              수정으로 돌아가기
            </Button>
            <Button
              type="button"
              variant="contained"
              color="primary"
              disabled={disabled}
              onClick={() => void run(publish)}
            >
              공개 반영
            </Button>
          </>
        ) : (
          <>
            {(error || stale) && (
              <Button type="button" variant="base" disabled={disabled} onClick={() => void run(reload)}>
                최신 내용과 비교
              </Button>
            )}
            {draft && (
              <Button
                type="button"
                variant="text"
                color="danger"
                disabled={disabled}
                onClick={() => setConfirmDiscard(true)}
              >
                수정본 폐기
              </Button>
            )}
            <Button
              type="submit"
              variant="contained"
              color="secondary"
              disabled={disabled || hasPendingFields || (stale && !rebasing)}
            >
              {rebasing ? '비교한 내용으로 수정본 저장' : '수정본 저장'}
            </Button>
            {draft && (
              <Button
                type="button"
                variant="contained"
                color="primary"
                disabled={disabled || hasPendingFields || stale || draft.usageConditionsChanged || dirty || rebasing}
                onClick={() => {
                  setConfirmDiscard(false);
                  setReviewing(true);
                }}
              >
                공개할 변경 검토
              </Button>
            )}
          </>
        )}
      </AdminActions>
    </form>
  );
}

function ContentPreview({ title, content }: { title: string; content: Content & { usageConditionsHtml: string } }) {
  return (
    <section className="min-w-0 space-y-2 rounded-lg border border-dark-200 p-3 [overflow-wrap:anywhere]">
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="font-medium">{content.name}</p>
      <p>{content.summary}</p>
      <SavedProductDescription description={(content.description ?? '') + content.usageConditionsHtml} />
    </section>
  );
}
