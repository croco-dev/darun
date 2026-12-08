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
import { AdminModal, AdminPanel, AdminSectionHeader, AdminSectionBody } from '@darun/ui-admin';
import { useRouter, usePathname, useSearchParams } from '@darun/utils-router';
import { useDisclosure } from '@mantine/hooks';
import { useCallback, useState } from 'react';
import { DraftPreview } from '../../content/DraftPreview';
import { useRefreshTranslationFreshness } from '../../llm-jobs/useRefreshTranslationFreshness';
import { ProductUsageConditionsModal } from './ProductUsageConditionsModal';

type ProductDetailDescriptionSectionProps = {
  slug: string;
};

export const ProductDetailDescriptionSection = ({ slug }: ProductDetailDescriptionSectionProps) => {
  const [isEditModalOpened, { open: openEditModal, close: closeEditModal }] = useDisclosure(false);
  const [isConditionsModalOpened, { open: openConditionsModal, close: closeConditionsModal }] = useDisclosure(false);
  const [isHistoryOpened, { open: openHistory, close: closeHistory }] = useDisclosure(false);
  const [draftBusy, setDraftBusy] = useState(false);
  const contentDraft = useProductContentDraft(slug);
  const draftState = contentDraft.state;
  const refreshTranslation = useRefreshTranslationFreshness();
  const refreshProductTranslation = (productId: string) => refreshTranslation({ productId });
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const descriptionJobId = params.get('descriptionJobId') ?? undefined;
  const onJobChange = useCallback(
    (id: string) => {
      const next = new URLSearchParams(params.toString());
      next.set('descriptionJobId', id);
      router.replace(`${pathname}?${next}`, { scroll: false });
    },
    [params, pathname, router]
  );

  return (
    <>
      <AdminPanel>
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
          {({ generate, chooseEvidence, reopenJob }) => (
            <>
              <AdminSectionHeader
                title="설명"
                className="flex-wrap"
                rightSide={
                  <div className="flex flex-wrap items-center gap-2">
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
                  </div>
                }
              />
              <div className="flex flex-wrap items-center gap-1 border-b border-border bg-muted/40 px-5 py-1.5">
                {chooseEvidence}
                <Button type="button" onClick={openConditionsModal} variant="text" color="secondary" size="sm">
                  사용 조건 편집
                </Button>
                <Button type="button" onClick={openHistory} variant="text" color="secondary" size="sm">
                  변경 이력
                </Button>
                <details className="group basis-full sm:basis-auto">
                  <summary className="inline-flex min-h-10 cursor-pointer items-center rounded-xl px-3 text-sm font-semibold text-foreground hover:bg-dark-100">
                    작업 ID로 후보 열기
                  </summary>
                  <div className="pb-2">{reopenJob}</div>
                </details>
              </div>
            </>
          )}
        </GenerateProductDescriptionButton>
        <AdminSectionBody>
          {contentDraft.error && (
            <div role="alert" className="mb-2 flex items-center gap-2 text-sm text-destructive">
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
          )}
          <ProductDescription slug={slug} />
        </AdminSectionBody>
      </AdminPanel>
      {isConditionsModalOpened && (
        <ProductUsageConditionsModal
          slug={slug}
          onClose={() => {
            closeConditionsModal();
            void contentDraft.refetch().catch(() => {});
          }}
        />
      )}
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
            if (!draftBusy) closeEditModal();
          }}
          title="공개 소개 수정본"
          maxWidth="max-w-4xl"
        >
          <ProductContentDraftEditor
            key={draftState.productId}
            state={draftState}
            slug={slug}
            onBusy={setDraftBusy}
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
      {!draftState?.enabled && (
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
