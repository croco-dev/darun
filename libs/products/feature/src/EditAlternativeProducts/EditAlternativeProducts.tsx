'use client';

import { Button, Plus, X } from '@darun/ui';
import {
  AdminField,
  AdminInput,
  AdminActions,
  AdminLoadingState,
  AdminErrorState,
  AdminEmptyState,
} from '@darun/ui-admin';
import { bind } from '@darun/utils-structure-react';
import { useEditAlternativeProducts } from './useEditAlternativeProducts';

const rowClassName = 'flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 py-1.5 text-sm';

export const EditAlternativeProducts = bind(
  useEditAlternativeProducts,
  ({
    selectedItems,
    removedItems,
    addedCount,
    searchItems,
    addAlternative,
    removeAlternative,
    submit,
    onCancel,
    query,
    updateQuery,
    loading,
    isLoading,
    isReady,
    isNotFound,
    error,
    retry,
  }) => {
    const disabled = loading || !isReady;
    const changed = addedCount > 0 || removedItems.length > 0;
    return (
      <form
        onSubmit={event => {
          event.preventDefault();
          void submit();
        }}
      >
        {isLoading ? (
          <AdminLoadingState title="대안 서비스를 불러오는 중..." />
        ) : error ? (
          <AdminErrorState
            error={error}
            action={
              <Button type="button" onClick={retry}>
                다시 시도
              </Button>
            }
          />
        ) : isNotFound ? (
          <AdminEmptyState title="상품을 찾을 수 없습니다." />
        ) : null}
        <div className="flex flex-col gap-5">
          <section aria-labelledby="selected-alternatives-heading" className="grid gap-2">
            <h3 id="selected-alternatives-heading" className="text-sm font-semibold text-dark-900">
              연결된 대안 <span className="font-normal text-dark-600">{selectedItems.length}개</span>
            </h3>
            {selectedItems.length === 0 && removedItems.length === 0 ? (
              <p className="rounded-lg bg-surface-100 px-3 py-3 text-sm text-dark-600">
                아직 연결된 대안이 없습니다. 아래에서 검색해 추가하세요.
              </p>
            ) : (
              <ul aria-label="선택한 대안 서비스" className="grid gap-1">
                {selectedItems.map(item => (
                  <li key={item.id} data-alternative-id={item.id} className={`${rowClassName} bg-surface-100`}>
                    <span className="min-w-0 truncate font-medium text-dark-900">{item.name}</span>
                    <Button
                      type="button"
                      variant="text"
                      color="secondary"
                      size="sm"
                      disabled={disabled}
                      aria-label={`${item.name} 제거`}
                      onClick={() => removeAlternative(item.id)}
                    >
                      <X size={16} aria-hidden="true" />
                    </Button>
                  </li>
                ))}
                {removedItems.map(item => (
                  <li key={item.id} className={`${rowClassName} border border-dashed border-cherry-300`}>
                    <span className="min-w-0 truncate text-dark-600 line-through">{item.name}</span>
                    <Button
                      type="button"
                      variant="text"
                      color="secondary"
                      size="sm"
                      disabled={disabled}
                      aria-label={`${item.name} 제거 취소`}
                      onClick={() => addAlternative(item.id)}
                    >
                      되돌리기
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-labelledby="search-alternatives-heading" className="grid gap-2">
            <h3 id="search-alternatives-heading" className="sr-only">
              대안 서비스 추가
            </h3>
            <AdminField label="서비스 검색해서 추가">
              <AdminInput
                type="text"
                placeholder="예: 토스"
                value={query}
                onChange={event => updateQuery(event.target.value)}
                disabled={disabled}
                onKeyDown={event => {
                  if (event.key === 'Enter') event.preventDefault();
                }}
                onKeyDownCapture={event => {
                  if (event.key !== 'Escape') return;
                  // Next renders the React root on document, where the modal also listens; only a capture-phase stop keeps
                  // Escape from closing the modal and discarding unsaved additions and removals.
                  event.stopPropagation();
                  if (event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  updateQuery('');
                }}
              />
            </AdminField>
            {searchItems.length > 0 && (
              <ul aria-label="검색 결과" className="grid max-h-60 gap-1 overflow-y-auto">
                {searchItems.map(item => (
                  <li key={item.id} className={`${rowClassName} border border-dark-150`}>
                    <span className="min-w-0 truncate text-dark-900">{item.name}</span>
                    <Button
                      type="button"
                      variant="contained"
                      color="secondary"
                      size="sm"
                      disabled={disabled}
                      aria-label={`${item.name} 추가`}
                      onClick={() => addAlternative(item.id)}
                    >
                      <Plus size={14} aria-hidden="true" className="mr-1" />
                      추가
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {changed && (
          <p role="status" className="mt-4 text-sm text-dark-700">
            저장하면{' '}
            {[addedCount > 0 && `${addedCount}개 추가`, removedItems.length > 0 && `${removedItems.length}개 제거`]
              .filter(Boolean)
              .join(', ')}
            됩니다.
            {removedItems.length > 0 && ' 제거한 대안에 작성한 추천 이유와 차이점 설명도 함께 삭제됩니다.'}
          </p>
        )}
        <AdminActions>
          {onCancel && (
            <Button type="button" variant="contained" color="secondary" onClick={onCancel} disabled={loading}>
              취소
            </Button>
          )}
          <Button type="submit" variant="contained" color="primary" disabled={disabled}>
            {loading ? '저장 중...' : '저장'}
          </Button>
        </AdminActions>
      </form>
    );
  }
);
