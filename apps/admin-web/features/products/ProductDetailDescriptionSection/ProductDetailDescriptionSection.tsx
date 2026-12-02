'use client';

import {
  EditProductDescription,
  GenerateProductDescriptionButton,
  ProductContentHistory,
  ProductDescription,
} from '@darun/products-feature';
import { ProductDescriptionContent } from '@darun/products-shell';
import { Button, Pencil } from '@darun/ui';
import { AdminModal, AdminPanel, AdminSectionHeader, AdminSectionBody } from '@darun/ui-admin';
import { useRouter, usePathname, useSearchParams } from '@darun/utils-router';
import { useDisclosure } from '@mantine/hooks';
import { useCallback } from 'react';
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
        <AdminSectionHeader
          title="설명"
          className="flex-wrap [&>div]:max-w-full"
          rightSide={
            <div className="flex flex-wrap items-center gap-2">
              <GenerateProductDescriptionButton
                slug={slug}
                descriptionJobId={descriptionJobId}
                onJobChange={onJobChange}
                onSaved={refreshProductTranslation}
                onEditUsageConditions={openConditionsModal}
              />
              <Button type="button" onClick={openConditionsModal} variant="contained" color="secondary" size="sm">
                사용 조건 편집
              </Button>
              <Button type="button" onClick={openHistory} variant="base" color="secondary" size="sm">
                변경 이력
              </Button>
              <Button
                type="button"
                onClick={openEditModal}
                variant="contained"
                color="secondary"
                size="sm"
                className="active:scale-[0.98] motion-reduce:transform-none"
              >
                <span className="inline-flex items-center gap-2">
                  <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">수정</span>
                </span>
              </Button>
            </div>
          }
        />
        <AdminSectionBody>
          <ProductDescription slug={slug} />
        </AdminSectionBody>
      </AdminPanel>
      {isConditionsModalOpened && <ProductUsageConditionsModal slug={slug} onClose={closeConditionsModal} />}
      {isHistoryOpened && (
        <AdminModal opened onClose={closeHistory} title="상품 소개 변경 이력" maxWidth="max-w-4xl">
          <ProductContentHistory
            key={slug}
            slug={slug}
            onSaved={productId => {
              refreshProductTranslation(productId);
              router.refresh();
            }}
          />
        </AdminModal>
      )}
      <AdminModal opened={isEditModalOpened} onClose={closeEditModal} title="설명 수정">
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
    </>
  );
};
