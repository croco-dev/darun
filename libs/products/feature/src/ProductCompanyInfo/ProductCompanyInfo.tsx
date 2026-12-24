'use client';

import { Button } from '@darun/ui';
import { AdminErrorState, AdminLoadingState } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useProductCompanyInfo } from './useProductCompanyInfo';

function formatStartAt(startAt: unknown) {
  if (!startAt) {
    return '-';
  }

  if (typeof startAt !== 'string' && typeof startAt !== 'number' && !(startAt instanceof Date)) {
    return '-';
  }

  const date = startAt instanceof Date ? startAt : new Date(startAt);

  if (Number.isNaN(date.getTime())) {
    return '-';
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}. ${month}. ${day}`;
}

export const ProductCompanyInfo = bind(useProductCompanyInfo, ({ company, loading, error, refetch }) => {
  if (loading) {
    return <AdminLoadingState size="sm" title="회사 정보를 불러오는 중..." />;
  }

  if (error) {
    return (
      <AdminErrorState
        error={error}
        title="회사 정보를 불러오지 못했습니다."
        action={
          <Button type="button" onClick={() => refetch()} variant="contained" color="primary">
            다시 시도
          </Button>
        }
      />
    );
  }

  if (!company) {
    return <p className="text-sm text-muted-foreground">연결된 회사가 없습니다.</p>;
  }

  const details = [company.type, formatStartAt(company.startAt) === '-' ? '' : `${formatStartAt(company.startAt)} 설립`]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <Link
        href={`/companies/${encodeURIComponent(company.id)}`}
        className="inline-flex min-h-10 items-center break-words text-sm font-medium text-foreground underline-offset-4 hover:underline xl:min-h-0"
      >
        {company.name.trim() || `이름 없는 회사 (${company.id})`}
      </Link>
      {details && <p className="text-xs text-muted-foreground">{details}</p>}
      {company.address && (
        <p className="break-words text-xs text-muted-foreground [word-break:keep-all]">{company.address}</p>
      )}
    </div>
  );
});
