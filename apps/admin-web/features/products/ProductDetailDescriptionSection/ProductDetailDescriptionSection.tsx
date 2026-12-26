'use client';

import {
  EditProductDescription,
  GenerateProductDescriptionButton,
  ProductContentDraftEditor,
  ProductContentHistory,
  ProductDescription,
  useProductContentDraft,
} from '@darun/products-feature';
import { ProductDescriptionContent } from '@darun/products-shell';
import { Button, Pencil } from '@darun/ui';
import {
  AdminModal,
  AdminMoreMenu,
  AdminMoreMenuItem,
  AdminSectionHeader,
  AdminSectionBody,
  useDiscardConfirmation,
} from '@darun/ui-admin';
import { useReplaceSearchParams, useRouter, useSearchParams } from '@darun/utils-router';
import { useDisclosure } from '@mantine/hooks';
import { useCallback, useRef, useState } from 'react';
import { DraftPreview } from '../../content/DraftPreview';
import { useRefreshTranslationFreshness } from '../../llm-jobs/useRefreshTranslationFreshness';
import { CollapsibleBlock, detailSectionHeaderClassName } from '../ProductDetailLayout';
import { ProductFileFormatsModal } from './ProductFileFormatsModal';
import { ProductUsageConditionsModal } from './ProductUsageConditionsModal';

type ProductDetailDescriptionSectionProps = {
  slug: string;
};

export const ProductDetailDescriptionSection = ({ slug }: ProductDetailDescriptionSectionProps) => {
  const [editorOpened, { open: openEditModal, close: closeEditor }] = useDisclosure(false);
  const [isConditionsModalOpened, { open: openConditionsModal, close: closeConditionsModal }] = useDisclosure(false);
  const [isFileFormatsOpened, { open: openFileFormats, close: closeFileFormats }] = useDisclosure(false);
  const [isHistoryOpened, { open: openHistory, close: closeHistory }] = useDisclosure(false);
  const [draftBusy, setDraftBusy] = useState(false);
  const hasUnsavedDraft = useRef<() => boolean>(null);
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(() => hasUnsavedDraft.current?.() ?? false);
  const contentDraft = useProductContentDraft(slug);
  const draftState = contentDraft.state;
  const refreshTranslation = useRefreshTranslationFreshness();
  const refreshProductTranslation = (productId: string) => refreshTranslation({ productId });
  const router = useRouter();
  const params = useSearchParams();
  const replaceParams = useReplaceSearchParams();
  // The page header edits the name and summary in this same editor and asks for it through the address.
  const editRequested = params.get('edit') === 'description';
  const isEditModalOpened = editorOpened || editRequested;
  const closeEditModal = () => {
    closeEditor();
    if (editRequested) replaceParams(search => search.delete('edit'));
  };
  const descriptionJobId = params.get('descriptionJobId') ?? undefined;
  const onJobChange = useCallback(
    (id: string | undefined) =>
      replaceParams(search => (id ? search.set('descriptionJobId', id) : search.delete('descriptionJobId'))),
    [replaceParams]
  );
  const draftStateError = contentDraft.error && (
    <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
      수정본 상태를 불러오지 못했습니다.
      <Button
        type="button"
        size="sm"
        variant="contained"
        color="secondary"
        onClick={() => void contentDraft.refetch().catch(() => {})}
      >
        다시 불러오기
      </Button>
    </div>
  );

  return (
    <>
      <div>
        <GenerateProductDescriptionButton
          slug={slug}
          descriptionJobId={descriptionJobId}
          onJobChange={onJobChange}
          onSaved={refreshProductTranslation}
          onEditUsageConditions={openConditionsModal}
          onImportCandidate={
            draftState?.enabled
              ? async jobId => {
                  await contentDraft.importCandidate(jobId);
                  openEditModal();
                }
              : undefined
          }
          importReplacesDraft={Boolean(draftState?.draft)}
          applyDisabled={
            !draftState || Boolean(draftState.draft && draftState.draft.baseRevision !== draftState.revision)
          }
        >
          {({ generate, chooseEvidence }) => (
            <AdminSectionHeader
              title="소개"
              className={`flex-wrap ${detailSectionHeaderClassName}`}
              rightSide={
                <div className="flex flex-wrap items-center gap-1">
                  {generate}
                  <Button
                    type="button"
                    onClick={openEditModal}
                    disabled={!draftState}
                    variant="contained"
                    color="secondary"
                    size="sm"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="whitespace-nowrap">{draftState?.enabled ? '공개 소개 수정본' : '수정'}</span>
                    </span>
                  </Button>
                  <AdminMoreMenu label="소개 도구 더보기">
                    {chooseEvidence}
                    <AdminMoreMenuItem onClick={openConditionsModal}>사용 조건 수정</AdminMoreMenuItem>
                    <AdminMoreMenuItem onClick={openFileFormats}>파일 형식 수정</AdminMoreMenuItem>
                    <AdminMoreMenuItem onClick={openHistory}>변경 이력</AdminMoreMenuItem>
                  </AdminMoreMenu>
                </div>
              }
            />
          )}
        </GenerateProductDescriptionButton>
        <AdminSectionBody>
          {draftStateError && !isEditModalOpened && <div className="mb-2">{draftStateError}</div>}
          <CollapsibleBlock label="소개">
            <ProductDescription slug={slug} />
          </CollapsibleBlock>
        </AdminSectionBody>
      </div>
      {isConditionsModalOpened && (
        <ProductUsageConditionsModal
          slug={slug}
          onClose={() => {
            closeConditionsModal();
            void contentDraft.refetch().catch(() => {});
          }}
        />
      )}
      {isFileFormatsOpened && <ProductFileFormatsModal key={slug} slug={slug} onClose={closeFileFormats} />}
      {isHistoryOpened && (
        <AdminModal opened onClose={closeHistory} title="상품 소개 변경 이력" maxWidth="max-w-4xl">
          <ProductContentHistory
            key={slug}
            slug={slug}
            onSaved={productId => {
              refreshProductTranslation(productId);
              void contentDraft.refetch().catch(() => {});
              router.refresh();
            }}
          />
        </AdminModal>
      )}
      {isEditModalOpened && draftState?.enabled && (
        <AdminModal
          opened
          onClose={() => {
            if (!draftBusy) confirmDiscard(closeEditModal);
          }}
          title="공개 소개 수정본"
          maxWidth="max-w-4xl"
        >
          <ProductContentDraftEditor
            key={draftState.productId}
            state={draftState}
            slug={slug}
            onBusy={setDraftBusy}
            unsavedRef={hasUnsavedDraft}
            onDraft={contentDraft.updateDraft}
            onReload={async () => (await contentDraft.refetch()).data?.adminProductContentDraft ?? null}
            onPublished={productId => {
              closeEditModal();
              refreshProductTranslation(productId);
              void contentDraft.refetch().catch(() => {});
              router.refresh();
            }}
          />
        </AdminModal>
      )}
      {discardGuard}
      {/* Which editor applies depends on this state, so neither opens until it is known. */}
      {isEditModalOpened && !draftState && draftStateError && (
        <AdminModal opened onClose={closeEditModal} title="소개 수정">
          {draftStateError}
        </AdminModal>
      )}
      {draftState?.enabled === false && (
        <AdminModal opened={isEditModalOpened} onClose={closeEditModal} title="설명 수정" maxWidth="max-w-4xl">
          <EditProductDescription
            slug={slug}
            onSaved={refreshProductTranslation}
            onSubmit={closeEditModal}
            onCancel={closeEditModal}
            renderPreview={(readDraft, disabled) => (
              <DraftPreview disabled={disabled}>
                {() => <ProductDescriptionContent description={readDraft()} emptyLabel="작성한 소개가 없습니다." />}
              </DraftPreview>
            )}
          />
        </AdminModal>
      )}
    </>
  );
};
