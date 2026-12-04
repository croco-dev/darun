'use client';

import {
  EditProductInfo,
  IndexProductButton,
  ProductInfo,
  PublishProductButton,
  useProductContentDraft,
} from '@darun/products-feature';
import { Button, ChevronRight, ExternalLink } from '@darun/ui';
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
  const { state, refetch } = useProductContentDraft(slug);
  const logoOnly = state?.enabled === true;

  return (
    <>
      <AdminPanel>
        <div className="p-5 border-b border-border">
          <div className="flex justify-between items-center">
            <ProductInfo slug={slug} />
          </div>
        </div>
        <div className="px-5 py-3 flex flex-wrap justify-between items-center gap-3">
          <Button
            as="a"
            href={`https://darun.io/ko/products/${encodeURIComponent(slug)}`}
            target="_blank"
            rel="noopener noreferrer"
            variant="text"
            color="secondary"
            size="sm"
            className="inline-flex items-center gap-1.5"
          >
            <span className="whitespace-nowrap">공개 페이지 열기</span>
            <ExternalLink size={14} className="shrink-0" aria-hidden="true" />
          </Button>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {logoOnly && (
              <Button as="a" href="#product-edit-description" variant="text" color="secondary" size="sm">
                이름·요약 수정본
              </Button>
            )}
            <Button
              id="product-edit-basic"
              onClick={openEditModal}
              disabled={!state}
              variant="contained"
              color="secondary"
              size="sm"
            >
              <span className="whitespace-nowrap">{logoOnly ? '로고 수정' : '기본 정보 수정'}</span>
            </Button>
            <PublishProductButton
              slug={slug}
              onPublished={productId => {
                refreshTranslation({ productId });
                void refetch().catch(() => {});
              }}
            />
          </div>
        </div>
        <details id="product-edit-translation" tabIndex={-1} className="group scroll-mt-20 border-t border-border">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-5 py-2 text-sm font-medium text-foreground hover:bg-muted">
            <ChevronRight
              size={16}
              className="shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none"
              aria-hidden="true"
            />
            <span className="whitespace-nowrap">검색·번역 동기화</span>
            <span className="hidden text-xs font-normal text-muted-foreground sm:inline">
              공개 내용을 바꾼 뒤 반영 상태를 확인합니다
            </span>
          </summary>
          <div className="grid gap-4 px-5 pb-4 pt-1 md:grid-cols-2">
            <section aria-label="영어 번역 상태" className="min-w-0 space-y-2">
              <h3 className="text-xs font-semibold text-muted-foreground">영어 번역</h3>
              <ProductTranslationRecovery slug={slug} />
            </section>
            <section aria-label="검색 색인 상태" className="min-w-0 space-y-2">
              <h3 className="text-xs font-semibold text-muted-foreground">검색 색인</h3>
              <IndexProductButton key={searchStatusVersion} slug={slug} />
            </section>
          </div>
        </details>
        <div className="border-t border-border px-5 py-3">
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
      <AdminModal opened={isEditModalOpened} onClose={closeEditModal} title={logoOnly ? '로고 수정' : '기본 정보 수정'}>
        {logoOnly && <p className="mb-3 text-sm text-muted-foreground">로고는 저장하면 공개 화면에 바로 반영됩니다.</p>}
        <EditProductInfo
          slug={slug}
          logoOnly={logoOnly}
          onSaved={productId => refreshTranslation({ productId })}
          onSubmit={closeEditModal}
          onCancel={closeEditModal}
        />
      </AdminModal>
    </>
  );
};
