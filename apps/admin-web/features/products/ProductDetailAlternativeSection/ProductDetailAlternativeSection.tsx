'use client';

import { useApolloClient, useQuery } from '@apollo/client/react';
import { EditAlternativeProducts } from '@darun/products-feature';
import { TempProductBySlugOnEditAlternativeProductsDocument } from '@darun/provider-graphql';
import { Button, ChevronRight, Pencil } from '@darun/ui';
import {
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  AdminModal,
  AdminSectionBody,
  AdminSectionHeader,
} from '@darun/ui-admin';
import { useDisclosure } from '@mantine/hooks';
import { useState } from 'react';
import { detailSectionHeaderClassName } from '../ProductDetailLayout';
import { EditManualAlternativeDescription } from './EditManualAlternativeDescription';
import { ProductAlternativeManagement } from './ProductAlternativeManagement';
import { refreshProductAlternativeManagement } from './refreshProductAlternativeManagement';

type ProductDetailAlternativeSectionProps = {
  slug: string;
};

export const ProductDetailAlternativeSection = ({ slug }: ProductDetailAlternativeSectionProps) => {
  const client = useApolloClient();
  const [isEditModalOpened, { open: openEditModal, close: closeEditModal }] = useDisclosure(false);
  const [isSavingAlternatives, setIsSavingAlternatives] = useState(false);
  const [descriptionTarget, setDescriptionTarget] = useState<{ slug: string; id: string; name: string }>();
  const { data, loading, error, refetch } = useQuery(TempProductBySlugOnEditAlternativeProductsDocument, {
    variables: { slug },
  });

  const alternatives = data?.tempProductBySlug?.manualAlternatives ?? [];
  const canEdit = !loading && !error && Boolean(data?.tempProductBySlug?.id);

  return (
    <>
      <div>
        <AdminSectionHeader
          className={detailSectionHeaderClassName}
          title="대안"
          rightSide={
            <Button
              type="button"
              onClick={openEditModal}
              disabled={!canEdit}
              variant="contained"
              color="secondary"
              size="sm"
            >
              <span className="whitespace-nowrap">
                {data?.tempProductBySlug && alternatives.length === 0 ? '대안 추가' : '대안 수정'}
              </span>
            </Button>
          }
        />
        <AdminSectionBody>
          {loading ? (
            <AdminLoadingState size="sm" title="대안 서비스를 불러오는 중..." />
          ) : error ? (
            <AdminErrorState
              error={error}
              action={
                <Button type="button" onClick={() => refetch()} variant="contained" color="secondary" size="sm">
                  다시 시도
                </Button>
              }
            />
          ) : !data?.tempProductBySlug ? (
            <AdminEmptyState title="상품을 찾을 수 없습니다." />
          ) : alternatives.length === 0 ? (
            <p className="text-sm text-muted-foreground">등록된 대안 서비스가 없습니다.</p>
          ) : (
            <div className="flex flex-col gap-3">
              <div
                role="group"
                className="flex flex-wrap gap-2"
                aria-label={`연결된 대안 서비스 ${alternatives.length}개`}
              >
                {alternatives.map(alt => (
                  <button
                    key={alt.id}
                    type="button"
                    aria-label={`${alt.name} 대안 설명 수정`}
                    onClick={() => setDescriptionTarget({ slug, id: alt.id, name: alt.name })}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 xl:min-h-8 transition hover:border-dark-300 hover:bg-surface-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 motion-reduce:transition-none"
                  >
                    <span className="text-sm font-medium text-foreground">{alt.name}</span>
                    <Pencil size={12} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </AdminSectionBody>
        {data?.tempProductBySlug?.id && !error && (
          <details className="group px-5 pb-4">
            <summary className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 text-sm font-medium xl:min-h-8 text-muted-foreground hover:text-foreground">
              <ChevronRight
                size={16}
                aria-hidden="true"
                className="shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
              />
              자동 추천 대안 관리
            </summary>
            <div className="mt-3">
              <ProductAlternativeManagement key={slug} slug={slug} />
            </div>
          </details>
        )}
      </div>
      <AdminModal
        opened={isEditModalOpened}
        onClose={() => {
          // Reopening mid-save would start a fresh editor from the pre-save list and could overwrite the save.
          if (!isSavingAlternatives) closeEditModal();
        }}
        title="대안 수정"
      >
        {isEditModalOpened && (
          <EditAlternativeProducts
            key={slug}
            slug={slug}
            onSubmit={() => {
              closeEditModal();
              void refetch().catch(() => {});
              void refreshProductAlternativeManagement(client, slug).catch(() => {});
            }}
            onCancel={closeEditModal}
            onSavingChange={setIsSavingAlternatives}
          />
        )}
      </AdminModal>
      {descriptionTarget?.slug === slug && (
        <EditManualAlternativeDescription
          key={descriptionTarget.id}
          slug={slug}
          alternative={descriptionTarget}
          onClose={() => setDescriptionTarget(undefined)}
        />
      )}
    </>
  );
};
