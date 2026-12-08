'use client';

import { Button } from '@darun/ui';
import {
  AdminField,
  AdminSelect,
  AdminActions,
  AdminInput,
  AdminLoadingState,
  AdminErrorState,
  AdminEmptyState,
} from '@darun/ui-admin';
import { bind } from '@darun/utils-structure-react';
import {
  type CompanySearchStatus,
  useEditProductCompany,
  type UseEditProductCompanyProps,
} from './useEditProductCompany';

function CompanySearchFeedback({ status, onRetry }: { status: CompanySearchStatus; onRetry: () => void }) {
  if (status.kind === 'loading') {
    return (
      <p role="status" className="text-sm text-dark-600">
        ‘{status.query}’ 회사를 찾는 중입니다.
      </p>
    );
  }
  if (status.kind === 'error') {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
        <span>회사를 검색하지 못했습니다. 결과가 없는 것이 아니니 다시 검색해 주세요.</span>
        <Button type="button" variant="contained" color="secondary" size="sm" onClick={onRetry}>
          다시 검색
        </Button>
      </div>
    );
  }
  if (status.kind === 'done' && status.count === 0) {
    return (
      <p role="status" className="text-sm text-dark-600">
        ‘{status.query}’와 일치하는 회사가 없습니다.{' '}
        <a href="/companies/new" target="_blank" rel="noreferrer" className="font-medium text-dark-900 underline">
          새 회사 등록(새 탭)
        </a>
      </p>
    );
  }
  if (status.kind === 'done') {
    return (
      <p role="status" className="text-sm text-dark-600">
        회사 {status.count}개를 찾았습니다. 아래에서 선택하세요.
      </p>
    );
  }
  return null;
}

const EditProductCompanyForm = bind(
  useEditProductCompany,
  ({
    form,
    handleSubmit,
    handleCancel,
    companies,
    searchValue,
    searchStatus,
    handleSearchChange,
    retrySearch,
    loading,
    isLoading,
    isReady,
    isNotFound,
    error,
    retry,
  }) => {
    const isBusy = loading || !isReady;
    return (
      <form onSubmit={form.onSubmit(handleSubmit)}>
        {isLoading ? (
          <AdminLoadingState title="연결된 회사를 불러오는 중..." />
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
        <div className="flex flex-col gap-3">
          <AdminField label="회사" error={form.errors.companyId}>
            <div className="flex flex-col gap-2">
              <AdminInput
                placeholder="회사 이름을 검색하세요"
                value={searchValue}
                disabled={isBusy}
                onChange={e => handleSearchChange(e.target.value)}
              />
              <CompanySearchFeedback status={searchStatus} onRetry={retrySearch} />
              <AdminSelect
                aria-label="연결할 회사"
                key={form.key('companyId')}
                disabled={isBusy}
                {...form.getInputProps('companyId')}
              >
                <option value="">선택하세요</option>
                {companies.map(company => (
                  <option key={company.value} value={company.value}>
                    {company.label}
                  </option>
                ))}
              </AdminSelect>
            </div>
          </AdminField>
        </div>

        <AdminActions>
          <Button
            type="button"
            variant="contained"
            color="secondary"
            onClick={handleCancel}
            disabled={loading}
            className="active:scale-[0.98] motion-reduce:transform-none"
          >
            취소
          </Button>
          <Button
            type="submit"
            variant="contained"
            color="primary"
            disabled={isBusy}
            className="active:scale-[0.98] motion-reduce:transform-none"
          >
            {loading ? '저장 중...' : '저장'}
          </Button>
        </AdminActions>
      </form>
    );
  }
);

export function EditProductCompany(props: UseEditProductCompanyProps) {
  return <EditProductCompanyForm key={props.slug} {...props} />;
}
