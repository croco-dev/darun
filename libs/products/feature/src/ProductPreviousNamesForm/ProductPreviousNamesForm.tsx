'use client';

import { Button, X } from '@darun/ui';
import { AdminEmptyState, AdminErrorState, AdminInput, AdminLoadingState } from '@darun/ui-admin';
import { bind } from '@darun/utils-structure-react';
import { useId } from 'react';
import { useProductPreviousNamesForm } from './useProductPreviousNamesForm';

export const ProductPreviousNamesForm = bind(
  useProductPreviousNamesForm,
  ({
    previousNames,
    changePreviousName,
    addPreviousName,
    removePreviousName,
    applyPreviousNames,
    isSaving,
    isLoading,
    isReady,
    isNotFound,
    error,
    retry,
  }) => {
    const isBusy = isSaving || !isReady;
    const hintId = useId();

    return (
      <form
        onSubmit={event => {
          event.preventDefault();
          void applyPreviousNames();
        }}
        className="flex flex-col gap-3"
      >
        {isLoading ? (
          <AdminLoadingState title="이전 이름을 불러오는 중..." />
        ) : error ? (
          <AdminErrorState
            error={error}
            action={
              <Button variant="contained" color="secondary" type="button" onClick={retry}>
                다시 시도
              </Button>
            }
          />
        ) : isNotFound ? (
          <AdminEmptyState title="상품을 찾을 수 없습니다." />
        ) : null}
        <p id={hintId} className="text-xs text-dark-500">
          리브랜딩 전에 쓰던 이름을 등록하면 그 이름으로 검색해도 이 서비스를 찾을 수 있습니다. 확인한 이름만
          등록하세요.
        </p>
        {previousNames.map((name, index) => (
          <div key={index} className="flex items-center gap-2">
            <AdminInput
              className="w-full min-w-0 flex-1"
              aria-label={`이전 이름 ${index + 1}`}
              aria-describedby={hintId}
              value={name}
              disabled={isBusy}
              onChange={event => changePreviousName(index, event.target.value)}
              placeholder="예전 서비스 이름"
            />
            <button
              type="button"
              onClick={() => removePreviousName(index)}
              disabled={isBusy}
              className="text-dark-400 hover:text-dark-700 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md p-2 transition-colors motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-dark-900/40 disabled:cursor-not-allowed disabled:opacity-50"
              title={`${name || `이전 이름 ${index + 1}`} 제거`}
              aria-label={`${name || `이전 이름 ${index + 1}`} 제거`}
            >
              <X size={16} className="shrink-0" aria-hidden="true" />
            </button>
          </div>
        ))}
        {previousNames.length === 0 && <p className="text-sm text-dark-600">등록된 이전 이름이 없습니다.</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="contained" color="secondary" type="button" onClick={addPreviousName} disabled={isBusy}>
            이전 이름 추가
          </Button>
          <Button type="submit" variant="contained" color="primary" disabled={isBusy}>
            {isSaving ? '저장 중...' : '저장'}
          </Button>
        </div>
      </form>
    );
  }
);
