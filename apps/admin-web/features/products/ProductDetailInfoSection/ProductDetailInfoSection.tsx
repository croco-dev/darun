'use client';

import { EditProductInfo, IndexProductButton, ProductInfo, PublishProductButton } from '@darun/products-feature';
import { Button, ExternalLink } from '@darun/ui';
import { AdminModal, AdminPanel } from '@darun/ui-admin';
import { useDisclosure } from '@mantine/hooks';
import { useState } from 'react';
import { ProductTranslationRecovery, ProductTranslationReviewSection } from '../../llm-jobs/TranslationRecovery';
import { useRefreshTranslationFreshness } from '../../llm-jobs/useRefreshTranslationFreshness';
import { ProductVisibilityControl } from './ProductVisibilityControl';

type ProductDetailInfoSectionProps = {
  slug: string;
};

export const ProductDetailInfoSection = ({ slug }: ProductDetailInfoSectionProps) => {
  const [isEditModalOpened, { open: openEditModal, close: closeEditModal }] = useDisclosure(false);
  const refreshTranslation = useRefreshTranslationFreshness();
  const [searchStatusVersion, setSearchStatusVersion] = useState(0);

  return (
    <>
      <AdminPanel>
        <div className="p-5 border-b border-dark-200">
          <div className="flex justify-between items-center">
            <ProductInfo slug={slug} />
          </div>
        </div>
        <div className="px-5 py-3 bg-surface-100/30 flex flex-wrap justify-between items-center gap-3">
          <Button
            as="a"
            href={`https://darun.io/ko/products/${encodeURIComponent(slug)}`}
            target="_blank"
            rel="noopener noreferrer"
            variant="contained"
            color="secondary"
            size="sm"
            className="inline-flex items-center gap-1.5 active:scale-[0.98] motion-reduce:transform-none"
          >
            <span className="whitespace-nowrap">서비스 바로가기</span>
            <ExternalLink size={14} className="shrink-0" aria-hidden="true" />
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              id="product-edit-basic"
              onClick={openEditModal}
              variant="base"
              color="secondary"
              size="sm"
              className="active:scale-[0.98] motion-reduce:transform-none"
            >
              <span className="whitespace-nowrap">기본 정보 수정</span>
            </Button>
            <div id="product-edit-translation" tabIndex={-1} className="scroll-mt-20">
              <ProductTranslationRecovery slug={slug} />
            </div>
            <IndexProductButton key={searchStatusVersion} slug={slug} />
            <PublishProductButton slug={slug} onPublished={productId => refreshTranslation({ productId })} />
          </div>
        </div>
        <div className="border-t border-dark-200 px-5 py-3">
          <ProductTranslationReviewSection slug={slug} />
        </div>
        <ProductVisibilityControl
          key={slug}
          slug={slug}
          onChanged={productId => {
            setSearchStatusVersion(value => value + 1);
            refreshTranslation({ productId });
          }}
        />
      </AdminPanel>
      <AdminModal opened={isEditModalOpened} onClose={closeEditModal} title="기본 정보 수정">
        <EditProductInfo
          slug={slug}
          onSaved={productId => refreshTranslation({ productId })}
          onSubmit={closeEditModal}
          onCancel={closeEditModal}
        />
      </AdminModal>
    </>
  );
};
