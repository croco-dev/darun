'use client';

import { markUpPlainProductDescription } from '@darun/products-domain/info';
import { Button } from '@darun/ui';
import { Editor, AdminActions, AdminEmptyState, AdminErrorState, AdminLoadingState } from '@darun/ui-admin';
import { bind } from '@darun/utils-structure-react';
import type { ReactNode } from 'react';
import { ProductDescriptionVerification, SavedProductDescription } from '../ProductDescription/ProductDescription';
import {
  normalizeProductDescriptionDraft,
  useEditProductDescription,
  type UseEditProductDescriptionProps,
} from './useEditProductDescription';

type EditProductDescriptionProps = UseEditProductDescriptionProps & {
  renderPreview?: (readDraft: () => string, disabled: boolean) => ReactNode;
};

const EditProductDescriptionForm = bind(
  ({ renderPreview, ...props }: EditProductDescriptionProps) => ({
    ...useEditProductDescription(props),
    renderPreview,
  }),
  ({
    form,
    submit,
    onCancel,
    loading,
    imageUploading,
    onImageUploadingChange,
    hasPendingFields,
    onPendingFieldsChange,
    saveError,
    descriptionError,
    descriptionLoading,
    descriptionReady,
    verificationError,
    verificationPending,
    retryDescription,
    hasServerChange,
    latestDescription,
    usageConditionsBlock,
    conflictRefresh,
    refreshAfterConflict,
    acceptLatestDescription,
    overwriteWithDraft,
    renderPreview,
  }) => (
    <form onSubmit={form.onSubmit(submit)}>
      <div className="flex flex-col gap-2">
        {descriptionReady ? (
          <Editor
            {...form.getInputProps('description')}
            value={markUpPlainProductDescription(form.getValues().description ?? '')}
            descriptionSections
            disabled={loading}
            editable={!loading}
            onImageUploadingChange={onImageUploadingChange}
            onPendingFieldsChange={onPendingFieldsChange}
          />
        ) : descriptionLoading ? (
          <AdminLoadingState title="설명을 불러오는 중..." />
        ) : descriptionError ? (
          <AdminErrorState
            title="설명을 불러오지 못했습니다."
            error={descriptionError}
            action={
              <Button type="button" variant="contained" color="primary" onClick={retryDescription}>
                다시 시도
              </Button>
            }
          />
        ) : (
          <AdminEmptyState title="상품을 찾을 수 없습니다." />
        )}
      </div>
      {usageConditionsBlock && (
        <p className="mt-3 text-sm text-dark-600">사용 조건은 설명 화면의 ‘사용 조건 수정’에서 관리합니다.</p>
      )}
      {!hasServerChange && (
        <ProductDescriptionVerification
          pending={verificationPending}
          error={verificationError}
          onRetry={retryDescription}
        />
      )}
      {imageUploading && (
        <p role="status" className="mt-3 text-sm text-dark-600">
          본문 이미지를 업로드하고 있습니다. 완료 후 저장할 수 있습니다.
        </p>
      )}
      {hasPendingFields && !imageUploading && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          본문에서 편집 중인 링크나 이미지 내용을 적용하거나 취소하면 저장할 수 있습니다.
        </p>
      )}
      {(hasServerChange || conflictRefresh) && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-warning-border bg-warning-subtle p-3 text-sm text-warning"
        >
          <p>저장된 소개가 변경되었습니다. 작성 중인 초안은 보관했습니다.</p>
          {conflictRefresh === 'loading' && <p>최신 본문을 불러오는 중입니다.</p>}
          {conflictRefresh === 'failed' && (
            <>
              <p>최신 본문을 불러오지 못했습니다.</p>
              <Button type="button" variant="contained" color="secondary" onClick={refreshAfterConflict}>
                최신 본문 다시 불러오기
              </Button>
            </>
          )}
          {!conflictRefresh && (
            <>
              <p className="mt-1">최신 본문을 사용하거나, 현재 초안으로 저장된 소개를 덮어쓸 수 있습니다.</p>
              <details className="mt-2 overflow-x-auto [overflow-wrap:anywhere]">
                <summary className="cursor-pointer">최신 본문 확인</summary>
                <SavedProductDescription description={latestDescription} />
              </details>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="contained"
                  color="secondary"
                  onClick={acceptLatestDescription}
                  disabled={!descriptionReady || loading || imageUploading}
                >
                  초안을 버리고 최신 본문 사용
                </Button>
                <Button
                  type="button"
                  variant="contained"
                  color="primary"
                  onClick={overwriteWithDraft}
                  disabled={!descriptionReady || loading || imageUploading || hasPendingFields}
                >
                  초안으로 덮어쓰기
                </Button>
              </div>
            </>
          )}
        </div>
      )}
      {saveError && (
        <p role="alert" className="mt-2 text-sm text-cherry-700">
          {saveError} 입력한 내용은 유지됩니다.
        </p>
      )}

      <AdminActions>
        {descriptionReady &&
          renderPreview?.(
            () => normalizeProductDescriptionDraft(form.getValues().description ?? '') + usageConditionsBlock,
            loading || imageUploading
          )}
        {onCancel && (
          <Button
            type="button"
            variant="contained"
            color="secondary"
            onClick={onCancel}
            disabled={loading || imageUploading}
          >
            취소
          </Button>
        )}
        <Button
          type="submit"
          variant="contained"
          color="primary"
          disabled={
            !descriptionReady ||
            loading ||
            imageUploading ||
            hasPendingFields ||
            hasServerChange ||
            verificationPending ||
            Boolean(verificationError)
          }
        >
          {loading ? '저장 중...' : '저장'}
        </Button>
      </AdminActions>
    </form>
  )
);

export function EditProductDescription(props: EditProductDescriptionProps) {
  return <EditProductDescriptionForm key={props.slug} {...props} />;
}
