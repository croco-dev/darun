'use client';

import { getCompanyFoundingDate } from '@darun/companies-domain/info';
import { Button, cn, focusRingClassName, formatCalendarDate } from '@darun/ui';
import {
  AdminListBody,
  AdminListPager,
  AdminListSearch,
  AdminListToolbar,
  listButtonTouchClassName,
} from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useAllCompanyListTable } from './useAllCompanyListTable';

const headerCell = 'px-4 py-2.5 text-left text-xs font-medium text-muted-foreground';
const bodyCell = 'px-4 py-2.5 text-sm';

export const AllCompanyListTable = bind(
  useAllCompanyListTable,
  ({ list, companies, totalCount, endCursor, hasNextPage, loading, refreshing, error, retry }) => (
    <div className="flex min-w-0 flex-col gap-3">
      <AdminListToolbar>
        <AdminListSearch value={list.query} onSearch={list.setQuery} label="회사 이름으로 검색" />
      </AdminListToolbar>
      <AdminListBody
        noun="회사"
        loading={loading}
        refreshing={refreshing}
        error={error}
        onRetry={retry}
        itemCount={companies.length}
        narrowed={!!list.query}
        onClearNarrowing={list.clearSearchAndFilter}
        pageNumber={list.pageNumber}
        onFirstPage={list.goFirst}
        emptyAction={
          <Button
            as={Link}
            href="/companies/new"
            variant="contained"
            color="primary"
            size="sm"
            className={listButtonTouchClassName}
          >
            회사 추가
          </Button>
        }
      >
        <table className="w-full table-fixed border-collapse" aria-label="회사 목록">
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className={headerCell}>
                이름
              </th>
              <th scope="col" className={cn(headerCell, 'w-32')}>
                유형
              </th>
              <th scope="col" className={cn(headerCell, 'hidden md:table-cell')}>
                주소
              </th>
              <th scope="col" className={cn(headerCell, 'hidden w-32 sm:table-cell')}>
                설립일
              </th>
              <th scope="col" className={cn(headerCell, 'hidden w-56 xl:table-cell')}>
                ID
              </th>
            </tr>
          </thead>
          <tbody>
            {companies.map(company => (
              <tr key={company.id} className="relative border-b border-border last:border-b-0 hover:bg-muted/60">
                <td className={bodyCell}>
                  <Link
                    href={`/companies/${encodeURIComponent(company.id)}`}
                    className={cn(
                      'block truncate rounded-md font-medium text-foreground after:absolute after:inset-0 hover:underline',
                      focusRingClassName
                    )}
                    title={company.name}
                  >
                    {company.name.trim() || `이름 없는 회사 (${company.id})`}
                  </Link>
                </td>
                <td className={cn(bodyCell, 'truncate text-muted-foreground')} title={company.type}>
                  {company.type || '-'}
                </td>
                <td
                  className={cn(bodyCell, 'hidden truncate text-muted-foreground md:table-cell')}
                  title={company.address}
                >
                  {company.address || '-'}
                </td>
                <td
                  className={cn(bodyCell, 'hidden whitespace-nowrap tabular-nums text-muted-foreground sm:table-cell')}
                >
                  {formatCalendarDate(getCompanyFoundingDate(company.startAt))}
                </td>
                <td
                  className={cn(bodyCell, 'hidden truncate font-mono text-xs text-muted-foreground xl:table-cell')}
                  title={company.id}
                >
                  {company.id}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </AdminListBody>
      {!loading && !error && (
        <AdminListPager
          noun="회사"
          totalCount={totalCount}
          pageNumber={list.pageNumber}
          itemCount={companies.length}
          hasNextPage={hasNextPage}
          loading={refreshing}
          onPrevious={list.goPrevious}
          onNext={() => list.goNext(endCursor)}
        />
      )}
    </div>
  )
);
