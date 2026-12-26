'use client';

import { EditProductFeatureItem, ProductFeatureTable, type ProductFeatureArchiveTarget } from '@darun/products-feature';
import { Button, Plus } from '@darun/ui';
import {
  AdminModal,
  AdminMoreMenu,
  AdminMoreMenuItem,
  AdminSectionHeader,
  AdminSectionBody,
  useDiscardConfirmation,
} from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { useDisclosure } from '@mantine/hooks';
import { useCallback, useRef, useState } from 'react';
import { useRefreshTranslationFreshness } from '../../llm-jobs/useRefreshTranslationFreshness';
import { detailSectionHeaderClassName } from '../ProductDetailLayout';
import {
  ComparisonDictionaryDialog,
  FeatureComparisonLinkDialog,
  type FeatureComparisonTarget,
} from './FeatureComparisonEditor';
import { FeatureReleaseDialog } from './FeatureReleaseDialog';
import { ProductFeatureArchiveDialog } from './ProductFeatureArchiveDialog';
import { ProductFeatureScreenshotEditor } from './ProductFeatureScreenshotEditor';

type ProductDetailFeatureSectionProps = {
  slug: string;
};

export const ProductDetailFeatureSection = ({ slug }: ProductDetailFeatureSectionProps) => {
  const [isEditModalOpened, { open: openEditModal, close: closeEditModal }] = useDisclosure(false);
  const [editTarget, setEditTarget] = useState<{ featureId: string; productId: string } | null>(null);
  const [screenshotFeatureId, setScreenshotFeatureId] = useState<string | null>(null);
  const [releaseTarget, setReleaseTarget] = useState<{ id: string; name: string } | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<ProductFeatureArchiveTarget | null>(null);
  const [dictionaryOpened, setDictionaryOpened] = useState(false);
  const [comparisonTarget, setComparisonTarget] = useState<FeatureComparisonTarget | null>(null);
  const refreshTranslation = useRefreshTranslationFreshness();
  const hasUnsavedFeature = useRef<() => boolean>(null);
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(() => hasUnsavedFeature.current?.() ?? false);
  const cancelEdit = () => confirmDiscard(closeEditModal);

  const editFeature = useCallback(
    (featureId: string, productId: string) => {
      setEditTarget({ featureId, productId });
      openEditModal();
    },
    [openEditModal]
  );

  return (
    <>
      <div>
        <AdminSectionHeader
          title="기능"
          className={detailSectionHeaderClassName}
          rightSide={
            <div className="flex flex-wrap items-center justify-end gap-1">
              <Button
                as={Link}
                href={`/products/${encodeURIComponent(slug)}/features/new`}
                variant="contained"
                color="secondary"
                size="sm"
                className="flex items-center gap-1.5"
              >
                <Plus size={16} className="shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">기능 추가</span>
              </Button>
              <AdminMoreMenu label="기능 도구 더보기">
                <AdminMoreMenuItem onClick={() => setDictionaryOpened(true)}>비교 기준 사전</AdminMoreMenuItem>
              </AdminMoreMenu>
            </div>
          }
        />
        <AdminSectionBody className="p-0">
          <ProductFeatureTable
            slug={slug}
            editFeature={editFeature}
            editScreenshots={setScreenshotFeatureId}
            editRelease={setReleaseTarget}
            editComparison={setComparisonTarget}
            changeArchive={setArchiveTarget}
          />
        </AdminSectionBody>
      </div>
      <AdminModal opened={isEditModalOpened} onClose={cancelEdit} title="기능 정보 수정">
        {isEditModalOpened && editTarget ? (
          <EditProductFeatureItem
            key={editTarget.featureId}
            {...editTarget}
            onSaved={savedId => refreshTranslation({ productSlug: slug, featureId: savedId })}
            onSubmit={closeEditModal}
            onCancel={cancelEdit}
            unsavedRef={hasUnsavedFeature}
          />
        ) : (
          <p className="text-sm text-dark-500 py-4 text-center break-words [word-break:keep-all]">
            선택된 기능 정보가 없습니다. 새로고침 후 다시 시도해 주세요.
          </p>
        )}
      </AdminModal>
      {discardGuard}
      {releaseTarget && (
        <FeatureReleaseDialog key={releaseTarget.id} feature={releaseTarget} onClose={() => setReleaseTarget(null)} />
      )}
      {dictionaryOpened && <ComparisonDictionaryDialog onClose={() => setDictionaryOpened(false)} />}
      {comparisonTarget && (
        <FeatureComparisonLinkDialog
          key={comparisonTarget.id}
          target={comparisonTarget}
          onClose={() => setComparisonTarget(null)}
        />
      )}
      {screenshotFeatureId && (
        <ProductFeatureScreenshotEditor
          key={screenshotFeatureId}
          featureId={screenshotFeatureId}
          onClose={() => setScreenshotFeatureId(null)}
        />
      )}
      {archiveTarget && (
        <ProductFeatureArchiveDialog
          target={archiveTarget}
          onClose={() => setArchiveTarget(null)}
          onChanged={() => refreshTranslation({ productId: archiveTarget.productId })}
        />
      )}
    </>
  );
};
