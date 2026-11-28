'use client';

import { Button, ChevronLeft, ChevronRight, formatCalendarDate } from '@darun/ui';
import { AdminPanel, AdminEmptyState, AdminErrorState, AdminLoadingState } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import React from 'react';
import { useAllCompanyListTable } from './useAllCompanyListTable';

type CompanyRecord = {
  id: string;
  name: string;
  type: string;
  address: string;
  startAt?: string | Date | null;
};

export const AllCompanyListTable = bind(
  useAllCompanyListTable,
  ({ companies, totalCount, totalPages, page, handlePage, loading, error, refetch }) => {
    if (loading && (!companies || companies.length === 0)) {
      return <AdminLoadingState />;
    }

    if (error) {
      return (
        <AdminErrorState
          error={error}
          action={
            <Button
              type="button"
              onClick={() => refetch()}
              variant="contained"
              color="primary"
              className="active:scale-[0.98] motion-reduce:transform-none"
            >
              <span className="select-none whitespace-nowrap">다시 시도</span>
            </Button>
          }
        />
      );
    }

    if (!companies || companies.length === 0) {
      return (
        <AdminPanel className="p-8">
          <AdminEmptyState title="등록된 기업이 없습니다." description="새로운 기업을 등록해 보세요." />
        </AdminPanel>
      );
    }

    const calculatedTotalPages = totalPages ?? (totalCount ? Math.ceil(totalCount / 50) : 1);

    return (
      <div className="flex flex-col gap-3">
        <AdminPanel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse table-fixed" aria-label="기업 목록">
              <thead className="bg-surface-100">
                <tr>
                  {dataTableColumns.map(col => (
                    <th
                      key={col.accessor}
                      className="border-b border-r border-dark-200 px-4 py-3 text-left text-sm font-medium text-dark-900 last:border-r-0"
                      style={{
                        width: col.accessor === 'id' ? 100 : col.accessor === 'startAt' ? 150 : undefined,
                      }}
                    >
                      {col.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(companies ?? []).map((record, index) => (
                  <tr
                    key={record.id}
                    className={`border-b border-dark-200 transition hover:bg-surface-100 ${
                      index % 2 === 0 ? 'bg-white' : 'bg-surface-100/30'
                    }`}
                  >
                    {dataTableColumns.map(col => (
                      <td
                        key={col.accessor}
                        className="border-r border-dark-200 px-4 py-3 text-sm text-dark-900 last:border-r-0 truncate"
                        title={col.render ? undefined : String(record[col.accessor as keyof CompanyRecord] ?? '-')}
                      >
                        {col.render ? col.render(record) : String(record[col.accessor as keyof CompanyRecord] ?? '-')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AdminPanel>
        {totalCount !== undefined && totalCount > 0 ? (
          <AdminPanel className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm text-dark-900 tabular-nums">
                총 {totalCount}개 중 {(page - 1) * 50 + 1}-{Math.min(page * 50, totalCount)}
              </p>
              {calculatedTotalPages > 1 ? (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="contained"
                    color="secondary"
                    size="sm"
                    onClick={() => handlePage(Math.max(1, page - 1))}
                    disabled={loading || page <= 1}
                    className="active:scale-[0.98] motion-reduce:transform-none"
                  >
                    <span className="inline-flex items-center gap-2 select-none whitespace-nowrap">
                      <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                      이전
                    </span>
                  </Button>
                  <span className="px-3 py-1 text-sm text-dark-900 font-medium tabular-nums select-none whitespace-nowrap">
                    {page} / {calculatedTotalPages}
                  </span>
                  <Button
                    type="button"
                    variant="contained"
                    color="secondary"
                    size="sm"
                    onClick={() => handlePage(Math.min(calculatedTotalPages, page + 1))}
                    disabled={loading || page >= calculatedTotalPages}
                    className="active:scale-[0.98] motion-reduce:transform-none"
                  >
                    <span className="inline-flex items-center gap-2 select-none whitespace-nowrap">
                      다음
                      <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </span>
                  </Button>
                </div>
              ) : null}
            </div>
          </AdminPanel>
        ) : null}
      </div>
    );
  }
);

const dataTableColumns: Array<{
  accessor: keyof CompanyRecord | 'startAt';
  title: string;
  render?: (record: CompanyRecord) => React.ReactNode;
}> = [
  {
    accessor: 'id',
    title: 'ID',
    render: ({ id }) => <span className="font-mono tabular-nums text-xs text-dark-600">{id}</span>,
  },
  {
    accessor: 'name',
    title: '이름',
    render: ({ id, name }) => (
      <Link className="underline" href={`/companies/${encodeURIComponent(id)}`}>
        {name.trim() || `이름 없는 회사 (${id})`}
      </Link>
    ),
  },
  { accessor: 'type', title: '유형' },
  { accessor: 'address', title: '주소' },
  {
    accessor: 'startAt',
    title: '설립일',
    render: ({ startAt }) => <span className="tabular-nums whitespace-nowrap">{formatCalendarDate(startAt)}</span>,
  },
];
