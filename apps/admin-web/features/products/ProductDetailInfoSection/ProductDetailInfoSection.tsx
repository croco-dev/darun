'use client';

import {
  contentReviewAnchor,
  EditProductInfo,
  IndexProductButton,
  ProductContentReviewPanel,
  PublishProductButton,
  useProductContentDraft,
} from '@darun/products-feature';
import { Button, ExternalLink } from '@darun/ui';
import { AdminModal } from '@darun/ui-admin';
import { useReplaceSearchParams, useRouter } from '@darun/utils-router';
import { useDisclosure } from '@mantine/hooks';
import { useState, type ReactNode } from 'react';
import { ProductTranslationRecovery, ProductTranslationReviewSection } from '../../llm-jobs/TranslationRecovery';
import { useRefreshTranslationFreshness } from '../../llm-jobs/useRefreshTranslationFreshness';
import { ProductDiscontinuationNoticeControl } from './ProductDiscontinuationNoticeControl';
import { ProductVisibilityControl } from './ProductVisibilityControl';

type SlugProps = { slug: string };

export function ProductDetailHeaderActions({ slug }: SlugProps) {
  const router = useRouter();
  const replaceParams = useReplaceSearchParams();
  const [isEditModalOpened, { open: openEditModal, close: closeEditModal }] = useDisclosure(false);
  const refreshTranslation = useRefreshTranslationFreshness();
  const { state } = useProductContentDraft(slug);
  // Until the state loads the header shows the usual buttons, disabled, so it does not wrap and push the page down.
  const logoOnly = state?.enabled !== false;

  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-2">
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
          <span className="whitespace-nowrap">공개 페이지</span>
          <ExternalLink size={14} className="shrink-0" aria-hidden="true" />
        </Button>
        {logoOnly && (
          <Button
            type="button"
            disabled={!state}
            onClick={() => replaceParams(search => search.set('edit', 'description'))}
            variant="text"
            color="secondary"
            size="sm"
          >
            이름·요약 수정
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
      </div>
      <AdminModal opened={isEditModalOpened} onClose={closeEditModal} title={logoOnly ? '로고 수정' : '기본 정보 수정'}>
        {logoOnly && <p className="mb-3 text-sm text-muted-foreground">로고는 저장하면 공개 화면에 바로 반영됩니다.</p>}
        <EditProductInfo
          slug={slug}
          logoOnly={logoOnly}
          onSaved={productId => refreshTranslation({ productId })}
          onSubmit={() => {
            closeEditModal();
            // The page header shows the name, summary and logo rendered on the server.
            router.refresh();
          }}
          onCancel={closeEditModal}
        />
      </AdminModal>
    </>
  );
}

export function ProductDetailPublishPrompt({ slug }: SlugProps) {
  const refreshTranslation = useRefreshTranslationFreshness();
  const { refetch } = useProductContentDraft(slug);
  return (
    <PublishProductButton
      slug={slug}
      onPublished={productId => {
        refreshTranslation({ productId });
        void refetch().catch(() => {});
      }}
    />
  );
}

function StatusRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-start gap-x-3 py-1.5">
      <dt className="pt-0.5 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/** Publication, translation, search and review state live here once instead of beside every section. */
export function ProductDetailStatus({ slug }: SlugProps) {
  const refreshTranslation = useRefreshTranslationFreshness();
  const [searchStatusVersion, setSearchStatusVersion] = useState(0);

  return (
    <dl className="-my-1.5">
      <StatusRow label="공개">
        <ProductVisibilityControl
          key={slug}
          slug={slug}
          onChanged={productId => {
            setSearchStatusVersion(value => value + 1);
            refreshTranslation({ productId });
          }}
        />
      </StatusRow>
      <StatusRow label="종료 안내">
        <ProductDiscontinuationNoticeControl key={`${slug}:${searchStatusVersion}`} slug={slug} />
      </StatusRow>
      <StatusRow label="영어 번역">
        <div id="product-edit-translation" tabIndex={-1} className="scroll-mt-20 space-y-1 focus:outline-none">
          <ProductTranslationRecovery slug={slug} compact />
          <ProductTranslationReviewSection slug={slug} />
        </div>
      </StatusRow>
      <StatusRow label="검색">
        <IndexProductButton key={searchStatusVersion} slug={slug} />
      </StatusRow>
      <StatusRow label="검토">
        <div id={contentReviewAnchor} tabIndex={-1} className="scroll-mt-20 focus:outline-none">
          <ProductContentReviewPanel slug={slug} />
        </div>
      </StatusRow>
    </dl>
  );
}
