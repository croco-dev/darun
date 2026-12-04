'use client';

import { gql } from '@apollo/client';
import type { EditProductLinkItemFragment } from '@darun/provider-graphql';
import { Button, cn, Globe, Link2, Pencil } from '@darun/ui';
import { AdminEmptyState, AdminErrorState, AdminLoadingState } from '@darun/ui-admin';
import { bind } from '@darun/utils-structure-react';
import { useState } from 'react';
import { EditProductLinkItem } from '../EditProductLinkItem';
import {
  getProductLinkIconSource,
  getProductLinkLabel,
  productLinkIconNeedsDarkBackground,
  productLinkRoleLabels,
} from '../productLinkPresentation';
import { type LinkCheck, ProductLinkCheckButton, ProductLinkCheckResult } from './ProductLinkCheck';
import { useProductLinkTable } from './useProductLinkTable';

gql`
  fragment ProductLinkTable on Product {
    links {
      ...EditProductLinkItem
    }
  }
`;

type ProductLinkRowProps = {
  link: EditProductLinkItemFragment;
  check: LinkCheck | undefined;
  request: 'pending' | 'failed' | undefined;
  onCheck: (id: string) => void;
  onEdit: (link: EditProductLinkItemFragment) => void;
};

function LinkIcon({
  src,
  role,
  isPrimary,
}: Pick<EditProductLinkItemFragment, 'role' | 'isPrimary'> & {
  src: string | null;
}) {
  const [hasError, setHasError] = useState(false);
  if (!src || hasError) {
    const FallbackIcon = role === 'official' ? Globe : Link2;
    return (
      <FallbackIcon className={cn('h-5 w-5 shrink-0', isPrimary ? 'text-white' : 'text-dark-500')} aria-hidden="true" />
    );
  }

  return (
    <img
      src={src}
      alt=""
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setHasError(true)}
      className={cn(
        'h-6 w-6 rounded-md p-0.5 object-contain',
        productLinkIconNeedsDarkBackground(src) ? 'bg-dark-900' : 'bg-white'
      )}
    />
  );
}

function ProductLinkRow({ link, check, request, onCheck, onEdit }: ProductLinkRowProps) {
  const label = getProductLinkLabel(link);
  const roleLabel = link.role ? productLinkRoleLabels[link.role].ko : '미분류';
  const iconSrc = getProductLinkIconSource(link.iconUrl);
  return (
    <tr className="border-b border-dark-200 hover:bg-surface-100 transition last:border-b-0">
      <td className="hidden border-r border-dark-200 px-4 py-3 sm:table-cell">
        <div className="flex justify-center">
          <div
            className={cn(
              'flex items-center justify-center rounded-xl p-2 text-center h-10 w-10 shrink-0 border',
              link.isPrimary ? 'bg-black border-black text-white' : 'bg-white border-dark-200 text-dark-800'
            )}
          >
            <LinkIcon key={iconSrc} src={iconSrc} role={link.role} isPrimary={link.isPrimary} />
          </div>
        </div>
      </td>
      <td className="border-r border-dark-200 px-2 py-3 sm:px-4">
        <div className="truncate text-sm font-medium text-dark-900" title={label}>
          {label}
        </div>
        {label !== roleLabel && <div className="text-xs text-dark-500">{roleLabel}</div>}
        {link.isPrimary && <div className="text-xs font-semibold text-foreground sm:hidden">대표 링크</div>}
      </td>
      <td className="border-r border-dark-200 px-2 py-3 sm:px-4">
        <div className="truncate text-sm text-dark-900">
          {link.link?.startsWith('http://') || link.link?.startsWith('https://') ? (
            <a
              href={link.link}
              target="_blank"
              rel="noopener noreferrer"
              className="text-info underline-offset-2 hover:underline hover:text-foreground"
              title={`${link.displayLink} (${link.link})`}
            >
              {link.displayLink} ({link.link})
            </a>
          ) : (
            <span className="text-dark-500" title={link.link}>
              {link.displayLink || link.link || '-'}
            </span>
          )}
        </div>
        <ProductLinkCheckResult check={check} url={link.link} />
      </td>
      <td className="hidden border-r border-dark-200 px-4 py-3 text-center sm:table-cell">
        {link.isPrimary ? (
          <span className="inline-flex items-center rounded-full bg-primary px-2.5 py-0.5 text-xs font-medium text-primary-foreground">
            대표 링크
          </span>
        ) : (
          <span className="inline-flex items-center rounded-full border border-border bg-background px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            일반
          </span>
        )}
      </td>
      <td className="px-1 py-3 sm:px-4">
        <div className="flex flex-col gap-1">
          <Button
            type="button"
            variant="text"
            color="secondary"
            size="sm"
            onClick={() => onEdit(link)}
            className="w-full whitespace-nowrap px-1"
          >
            <span className="inline-flex items-center gap-2">
              <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
              정보 수정
            </span>
          </Button>
          <ProductLinkCheckButton
            label={label}
            checking={request === 'pending' || check?.state === 'InProgress'}
            failed={request === 'failed'}
            onCheck={() => onCheck(link.id)}
          />
        </div>
      </td>
    </tr>
  );
}

function ProductLinkRows({
  links,
  loading,
  error,
  refreshLinks,
  editLink,
  checkLink,
  checks,
  checksError,
  refreshChecks,
  requests,
}: Pick<
  ReturnType<typeof useProductLinkTable>,
  | 'links'
  | 'loading'
  | 'error'
  | 'refreshLinks'
  | 'editLink'
  | 'checkLink'
  | 'checks'
  | 'checksError'
  | 'refreshChecks'
  | 'requests'
>) {
  if (loading) {
    return <AdminLoadingState />;
  }

  if (error) {
    return (
      <AdminErrorState
        error={error}
        action={
          <Button
            type="button"
            onClick={refreshLinks}
            variant="contained"
            color="primary"
            className="active:scale-[0.98] motion-reduce:transform-none"
          >
            다시 시도
          </Button>
        }
      />
    );
  }

  if (!links || links.length === 0) {
    return <AdminEmptyState title="등록된 링크가 없습니다." description="우측 상단 버튼으로 등록해보세요." />;
  }

  return (
    <div className="overflow-x-auto">
      {checksError && (
        <div className="flex items-center gap-2 px-4 py-2 text-sm" role="status">
          링크 점검 기록을 불러오지 못했습니다.
          <Button type="button" variant="base" size="sm" onClick={() => void refreshChecks().catch(() => undefined)}>
            다시 불러오기
          </Button>
        </div>
      )}
      <table className="w-full border-collapse table-fixed" aria-label="링크 목록">
        <thead className="bg-surface-100 text-left text-dark-900">
          <tr>
            <th className="hidden w-[80px] border-b border-r border-dark-200 px-4 py-3 text-center text-sm font-medium text-dark-900 sm:table-cell">
              아이콘
            </th>
            <th className="w-[30%] border-b border-r border-dark-200 px-2 py-3 text-sm font-medium text-dark-900 sm:w-[150px] sm:px-4">
              이름
            </th>
            <th className="border-b border-r border-dark-200 px-2 py-3 text-sm font-medium text-dark-900 sm:px-4">
              링크
            </th>
            <th className="hidden w-[120px] border-b border-r border-dark-200 px-4 py-3 text-center text-sm font-medium text-dark-900 sm:table-cell">
              대표 링크
            </th>
            <th className="w-[108px] border-b border-dark-200 px-2 py-3 text-sm font-medium text-dark-900 sm:w-[120px] sm:px-4">
              <span className="sr-only">수정 및 점검</span>
            </th>
          </tr>
        </thead>
        <tbody className="bg-white">
          {links.map(link => (
            <ProductLinkRow
              key={link.id}
              link={link}
              check={checks?.find(check => check.linkId === link.id)}
              request={requests[link.id]}
              onCheck={checkLink}
              onEdit={editLink}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const ProductLinkTable = bind(useProductLinkTable, ({ closeEditModal, finishEdit, link, slug, ...rows }) => (
  <>
    <ProductLinkRows {...rows} />
    {link && (
      <EditProductLinkItem slug={slug} link={link} links={rows.links} onSubmit={finishEdit} onCancel={closeEditModal} />
    )}
  </>
));
