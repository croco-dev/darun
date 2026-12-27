'use client';

import type { ProductAttributionSource } from '@darun/analytics-client';
import { Chip, LogoImage, Skeleton } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { RankBadge } from '../../uis';
import { getLocalizedTag } from '../../utils/localization';
import { CompareButton } from '../CompareButton';

const listClassName =
  'flex w-full flex-col divide-y divide-border overflow-hidden rounded-card border border-border bg-background';
const rowClassName = 'flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5';

/** One bordered list whose rows are separated by hairlines; ranked lists render an ordered list. */
export function ProductRowList({
  label,
  ordered = false,
  children,
}: {
  label: string;
  ordered?: boolean;
  children: ReactNode;
}) {
  const List = ordered ? 'ol' : 'ul';
  return (
    <List aria-label={label} className={listClassName}>
      {children}
    </List>
  );
}

type RowProduct = {
  name: string;
  slug: string;
  logoUrl?: string | null;
  summary?: string | null;
  tags?: readonly { name: string }[];
};

export function ProductRow({
  product,
  href,
  rank,
  trailing,
  compareSource,
  nameAs: Name = 'h2',
  onClick,
  itemRef,
}: {
  product: RowProduct;
  href: string;
  rank?: number;
  /** Read-only value at the end of the row, such as the vote count or the date it was added. */
  trailing?: ReactNode;
  compareSource?: ProductAttributionSource;
  nameAs?: 'h2' | 'h3';
  onClick?: () => void;
  itemRef?: (item: HTMLLIElement | null) => void;
}) {
  const t = useTranslations('ProductDetail');
  const locale = useLocale();
  const category = product.tags?.[0]?.name;

  return (
    <li
      ref={itemRef}
      className={`group relative flex-wrap ${rowClassName} transition-colors duration-150 hover:bg-muted/40 has-[a:focus-visible]:bg-muted/40 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-inset has-[a:focus-visible]:ring-ring/60 motion-reduce:transition-none`}
    >
      {rank !== undefined && <RankBadge rank={rank} size="md" />}
      <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-background ring-1 ring-inset ring-black/[0.06]">
        <LogoImage
          src={product.logoUrl ?? undefined}
          fallbackSrc="/images/default-product-icon.svg"
          fallbackLabel={product.name}
          alt={t('productItem.logoAlt', { name: product.name })}
          width={40}
          height={40}
          className="h-full w-full object-contain"
        />
      </div>
      {/* The basis lets the row wrap at large text sizes instead of squeezing the name to nothing. */}
      <div className="flex min-w-0 shrink grow basis-20 flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
        <Link
          href={href}
          onClick={onClick}
          className="flex min-w-0 flex-col sm:flex-1 focus-visible:outline-none after:absolute after:inset-0 after:content-['']"
        >
          <Name className="m-0 truncate text-[0.9375rem] font-semibold leading-snug tracking-tight text-foreground">
            {product.name}
          </Name>
          {product.summary && (
            <p className="m-0 line-clamp-2 text-sm leading-normal text-muted-foreground sm:line-clamp-1">
              {product.summary}
            </p>
          )}
        </Link>
        {category && (
          <Chip color="filledGray" variant="square" className="hidden md:inline-flex">
            {getLocalizedTag(category, locale)}
          </Chip>
        )}
        {trailing && <div className="relative z-10 flex shrink-0 sm:min-w-16 sm:justify-end">{trailing}</div>}
      </div>
      {compareSource && (
        <CompareButton
          slug={product.slug}
          name={product.name}
          source={compareSource}
          compact
          className="relative z-10 shrink-0"
        />
      )}
    </li>
  );
}

export function ProductRowListSkeleton({
  rows,
  ranked = false,
  trailing = true,
}: {
  rows: number;
  ranked?: boolean;
  /** Off for lists whose rows end without a count or date, so the loaded rows do not lose a column. */
  trailing?: boolean;
}) {
  return (
    <div aria-hidden="true" className={listClassName}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className={rowClassName}>
          {ranked && <Skeleton className="h-5 w-5 rounded" />}
          <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-1/3 rounded" />
            <Skeleton className="h-3.5 w-2/3 rounded" />
          </div>
          {trailing && <Skeleton className="h-4 w-12 rounded" />}
        </div>
      ))}
    </div>
  );
}
