'use client';

import { EditProductFeatureItem, ProductFeatureTable, type ProductFeatureArchiveTarget } from '@darun/products-feature';
import { Button } from '@darun/ui';
import { AdminModal, AdminPanel, AdminSectionHeader, AdminSectionBody } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { useDisclosure } from '@mantine/hooks';
import { useCallback, useState } from 'react';
import { TranslationRecovery } from '../../llm-jobs/TranslationRecovery';
import { useRefreshTranslationFreshness } from '../../llm-jobs/useRefreshTranslationFreshness';
import {
  ComparisonDictionaryDialog,
  FeatureComparisonLinkDialog,
  type FeatureComparisonTarget,
} from './FeatureComparisonEditor';
import { ProductFeatureArchiveDialog } from './ProductFeatureArchiveDialog';
import { ProductFeatureScreenshotEditor } from './ProductFeatureScreenshotEditor';

type ProductDetailFeatureSectionProps = {
  slug: string;
};

export const ProductDetailFeatureSection = ({ slug }: ProductDetailFeatureSectionProps) => {
  const [isEditModalOpened, { open: openEditModal, close: closeEditModal }] = useDisclosure(false);
  const [editTarget, setEditTarget] = useState<{ featureId: string; productId: string } | null>(null);
  const [screenshotFeatureId, setScreenshotFeatureId] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<ProductFeatureArchiveTarget | null>(null);
  const [dictionaryOpened, setDictionaryOpened] = useState(false);
  const [comparisonTarget, setComparisonTarget] = useState<FeatureComparisonTarget | null>(null);
  const refreshTranslation = useRefreshTranslationFreshness();

  const editFeature = useCallback(
    (featureId: string, productId: string) => {
      setEditTarget({ featureId, productId });
      openEditModal();
    },
    [openEditModal]
  );

  return (
    <>
      <AdminPanel>
        <AdminSectionHeader
          title="기능 관리"
          rightSide={
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="contained"
                color="secondary"
                size="sm"
                onClick={() => setDictionaryOpened(true)}
              >
                비교 기준 사전
              </Button>
              <Button
                as={Link}
                href={`/products/${encodeURIComponent(slug)}/features/new`}
                variant="contained"
                color="primary"
                size="sm"
                className="active:scale-[0.98] motion-reduce:transform-none"
              >
                <span className="whitespace-nowrap">새 기능 추가</span>
              </Button>
            </div>
          }
        />
        <AdminSectionBody className="p-0">
          <ProductFeatureTable
            slug={slug}
            editFeature={editFeature}
            editScreenshots={setScreenshotFeatureId}
            editComparison={setComparisonTarget}
            changeArchive={setArchiveTarget}
            translationAction={id => (
              <TranslationRecovery compact entityType="ProductFeature" entityId={id} fields={['name', 'summary']} />
            )}
          />
        </AdminSectionBody>
      </AdminPanel>
      <AdminModal opened={isEditModalOpened} onClose={closeEditModal} title="기능 정보 수정">
        {isEditModalOpened && editTarget ? (
          <EditProductFeatureItem
            key={editTarget.featureId}
            {...editTarget}
            onSaved={savedId => refreshTranslation({ productSlug: slug, featureId: savedId })}
            onSubmit={closeEditModal}
            onCancel={closeEditModal}
          />
        ) : (
          <p className="text-sm text-dark-500 py-4 text-center break-words [word-break:keep-all]">
            선택된 기능 정보가 없습니다. 새로고침 후 다시 시도해 주세요.
          </p>
        )}
      </AdminModal>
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
