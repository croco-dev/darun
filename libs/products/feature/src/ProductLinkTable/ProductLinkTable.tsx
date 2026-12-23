'use client';

import { gql } from '@apollo/client';
import type { EditProductLinkItemFragment } from '@darun/provider-graphql';
import { Button, Chip, cn, Globe, Link2, Pencil } from '@darun/ui';
import { AdminErrorState, AdminLoadingState } from '@darun/ui-admin';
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
    <li className="flex items-start gap-3 px-5 py-2.5 transition-colors hover:bg-surface-100 motion-reduce:transition-none">
      <div
        className={cn(
          'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border p-1.5',
          link.isPrimary ? 'border-black bg-black text-white' : 'border-dark-200 bg-white text-dark-800'
        )}
      >
        <LinkIcon key={iconSrc} src={iconSrc} role={link.role} isPrimary={link.isPrimary} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <span className="truncate font-medium text-foreground" title={label}>
            {label}
          </span>
          {label !== roleLabel && <span className="shrink-0 text-xs text-muted-foreground">{roleLabel}</span>}
          {link.isPrimary && <Chip color="filledDark">대표 링크</Chip>}
        </div>
        <div className="truncate text-sm">
          {link.link?.startsWith('http://') || link.link?.startsWith('https://') ? (
            <a
              href={link.link}
              target="_blank"
              rel="noopener noreferrer"
              className="text-info underline-offset-2 hover:text-foreground hover:underline"
              title={link.link}
            >
              {link.displayLink || link.link}
            </a>
          ) : (
            <span className="text-muted-foreground" title={link.link}>
              {link.displayLink || link.link || '-'}
            </span>
          )}
        </div>
        <ProductLinkCheckResult check={check} url={link.link} />
      </div>
      <div className="flex shrink-0 items-start gap-0.5">
        <Button
          type="button"
          variant="text"
          color="secondary"
          size="sm"
          onClick={() => onEdit(link)}
          aria-label={`${label} 정보 수정`}
          className="min-h-10 gap-1.5 px-2 py-1.5 font-medium xl:min-h-8"
        >
          <Pencil size={14} className="shrink-0" aria-hidden="true" />
          수정
        </Button>
        <ProductLinkCheckButton
          label={label}
          checking={request === 'pending' || check?.state === 'InProgress'}
          failed={request === 'failed'}
          onCheck={() => onCheck(link.id)}
        />
      </div>
    </li>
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
    return <AdminLoadingState size="sm" className="px-5" />;
  }

  if (error) {
    return (
      <AdminErrorState
        error={error}
        action={
          <Button type="button" onClick={refreshLinks} variant="contained" color="primary">
            다시 시도
          </Button>
        }
      />
    );
  }

  if (!links || links.length === 0) {
    return <p className="px-5 pb-4 text-sm text-muted-foreground">등록된 링크가 없습니다.</p>;
  }

  return (
    <div className="pb-2">
      {checksError && (
        <div className="flex items-center gap-2 px-4 py-2 text-sm" role="status">
          링크 점검 기록을 불러오지 못했습니다.
          <Button type="button" variant="base" size="sm" onClick={() => void refreshChecks().catch(() => undefined)}>
            다시 불러오기
          </Button>
        </div>
      )}
      <ul aria-label="링크 목록">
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
      </ul>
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
