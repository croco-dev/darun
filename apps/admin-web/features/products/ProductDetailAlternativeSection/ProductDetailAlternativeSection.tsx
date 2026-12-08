'use client';

import { useApolloClient, useQuery } from '@apollo/client/react';
import { EditAlternativeProducts } from '@darun/products-feature';
import { TempProductBySlugOnEditAlternativeProductsDocument } from '@darun/provider-graphql';
import { Button, Layers } from '@darun/ui';
import {
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  AdminModal,
  AdminPanel,
  AdminSectionBody,
  AdminSectionHeader,
} from '@darun/ui-admin';
import { useDisclosure } from '@mantine/hooks';
import { useState } from 'react';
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
      <AdminPanel>
        <AdminSectionHeader
          title="다른 서비스(대안)"
          rightSide={
            <Button
              type="button"
              onClick={openEditModal}
              disabled={!canEdit}
              variant="contained"
              color="secondary"
              size="sm"
            >
              <span className="whitespace-nowrap">대안 서비스 수정/추가</span>
            </Button>
          }
        />
        <AdminSectionBody>
          {loading ? (
            <AdminLoadingState title="대안 서비스를 불러오는 중..." />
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
            <AdminEmptyState
              title="등록된 대안 서비스가 없습니다."
              description="상단의 '대안 서비스 수정/추가' 버튼을 눌러 이 서비스와 유사하거나 비교 가능한 대안 서비스를 연결하세요."
              action={
                <Button
                  type="button"
                  onClick={openEditModal}
                  disabled={!canEdit}
                  variant="contained"
                  color="secondary"
                  size="sm"
                >
                  <span className="whitespace-nowrap">대안 서비스 연결</span>
                </Button>
              }
            />
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-xs font-medium text-dark-500 tabular-nums">
                현재 연결된 대안 서비스 ({alternatives.length}개):
              </p>
              <div className="flex flex-wrap gap-2.5">
                {alternatives.map(alt => (
                  <button
                    key={alt.id}
                    type="button"
                    aria-label={`${alt.name} 대안 설명 편집`}
                    onClick={() => setDescriptionTarget({ slug, id: alt.id, name: alt.name })}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dark-200 bg-surface-100/50 hover:bg-surface-100 hover:border-dark-300 transition shadow-sm focus-visible:ring-2 focus-visible:ring-dark-900/60"
                  >
                    <Layers size={14} className="text-brown-500" />
                    <span className="text-sm font-semibold text-dark-900">{alt.name}</span>
                    <span className="text-xs text-dark-600">설명 편집</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </AdminSectionBody>
        {data?.tempProductBySlug?.id && !error && (
          <AdminSectionBody>
            <ProductAlternativeManagement key={slug} slug={slug} />
          </AdminSectionBody>
        )}
      </AdminPanel>
      <AdminModal
        opened={isEditModalOpened}
        onClose={() => {
          // Reopening mid-save would start a fresh editor from the pre-save list and could overwrite the save.
          if (!isSavingAlternatives) closeEditModal();
        }}
        title="다른 서비스(대안) 관리"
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
