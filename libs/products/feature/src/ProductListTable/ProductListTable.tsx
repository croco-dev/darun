'use client';

import { Button, Chip, LogoImage, cn, focusRingClassName, formatDate } from '@darun/ui';
import {
  AdminListBody,
  AdminListFilter,
  AdminListPager,
  AdminListSearch,
  AdminListSortSelect,
  AdminListToolbar,
  listButtonTouchClassName,
} from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { useProductListTable } from './useProductListTable';

const statusOptions = [
  { value: 'ALL', label: '전체' },
  { value: 'DRAFT', label: '초안' },
  { value: 'PUBLISHED', label: '공개' },
  { value: 'PAUSED', label: '공개 중지' },
] as const;

const sortOptions = [
  { value: 'NEWEST', label: '최근 등록순' },
  { value: 'RECENTLY_UPDATED', label: '최근 수정순' },
] as const;

const headerCell = 'px-4 py-2.5 text-left text-xs font-medium text-muted-foreground';

export function ProductListTable() {
  const { list, products, totalCount, endCursor, hasNextPage, loading, refreshing, error, retry } =
    useProductListTable();

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <AdminListToolbar>
        <AdminListSearch value={list.query} onSearch={list.setQuery} label="서비스 이름이나 주소로 검색" />
        <AdminListFilter
          legend="공개 상태"
          options={statusOptions}
          value={list.filter ?? 'ALL'}
          onChange={list.setFilter}
        />
        <AdminListSortSelect options={sortOptions} value={list.sort ?? 'NEWEST'} onChange={list.setSort} />
      </AdminListToolbar>
      <AdminListBody
        noun="서비스"
        loading={loading}
        refreshing={refreshing}
        error={error}
        onRetry={retry}
        itemCount={products.length}
        narrowed={!!list.query || list.filter !== 'ALL'}
        onClearNarrowing={list.clearSearchAndFilter}
        pageNumber={list.pageNumber}
        onFirstPage={list.goFirst}
        emptyAction={
          <Button
            as={Link}
            href="/products/new"
            variant="contained"
            color="primary"
            size="sm"
            className={listButtonTouchClassName}
          >
            서비스 추가
          </Button>
        }
      >
        <table className="w-full table-fixed border-collapse" aria-label="서비스 목록">
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className={cn(headerCell, 'md:w-[34%]')}>
                서비스
              </th>
              <th scope="col" className={cn(headerCell, 'hidden md:table-cell')}>
                요약
              </th>
              <th scope="col" className={cn(headerCell, 'hidden w-44 lg:table-cell')}>
                주소
              </th>
              <th scope="col" className={cn(headerCell, 'hidden w-32 text-right min-[360px]:table-cell')}>
                최근 수정
              </th>
            </tr>
          </thead>
          <tbody>
            {products.map(product => (
              <tr key={product.id} className="relative border-b border-border last:border-b-0 hover:bg-muted/60">
                <td className="px-4 py-2.5 text-sm">
                  <Link
                    href={`/products/${encodeURIComponent(product.slug)}`}
                    className={cn(
                      'flex min-w-0 items-center gap-3 rounded-md font-medium text-foreground after:absolute after:inset-0',
                      focusRingClassName
                    )}
                  >
                    <LogoImage
                      src={product.logoUrl}
                      fallbackSrc="/images/default-product-icon.svg"
                      fallbackLabel={product.name}
                      alt=""
                      aria-hidden
                      width={28}
                      height={28}
                      className="h-7 w-7 shrink-0 rounded-lg object-contain ring-1 ring-inset ring-black/[0.06]"
                    />
                    <span className="truncate hover:underline" title={product.name}>
                      {product.name}
                    </span>
                    {!product.publishedAt && (
                      <Chip color="filledGray" className="shrink-0">
                        초안
                      </Chip>
                    )}
                  </Link>
                </td>
                <td className="hidden px-4 py-2.5 text-sm text-muted-foreground md:table-cell">
                  <div className="truncate" title={product.summary || undefined}>
                    {product.summary || '—'}
                  </div>
                </td>
                <td className="hidden px-4 py-2.5 lg:table-cell">
                  <div className="truncate font-mono text-xs text-muted-foreground" title={product.slug}>
                    {product.slug}
                  </div>
                </td>
                <td className="hidden whitespace-nowrap px-4 py-2.5 text-right text-sm min-[360px]:table-cell tabular-nums text-muted-foreground">
                  {formatDate(product.updatedAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </AdminListBody>
      {!loading && !error && (
        <AdminListPager
          noun="서비스"
          totalCount={totalCount}
          pageNumber={list.pageNumber}
          itemCount={products.length}
          hasNextPage={hasNextPage}
          loading={refreshing}
          onPrevious={list.goPrevious}
          onNext={() => list.goNext(endCursor)}
        />
      )}
    </div>
  );
}
