'use client';

import type { ProductAttributionSource } from '@darun/analytics-client';
import { Chip, Skeleton } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale } from 'next-intl';
import type { MouseEventHandler, ReactNode } from 'react';
import { ProductItem, RankBadge } from '../../uis';
import { getLocalizedTag } from '../../utils/localization';
import { CompareButton } from '../CompareButton';
import { ProductVoteCount } from '../ProductVoteCount';

type ProductFragment = {
  id: string;
  name: string;
  slug: string;
  logoUrl?: string | null;
  summary?: string | null;
  voteCount?: number | null;
  tags: Array<{
    id: string;
    name: string;
  }>;
};

type ProductCardProps = {
  product: ProductFragment;
  /** A list of one category leaves the chip out: every card would repeat it or name a secondary tag. */
  showCategory?: boolean;
  rank?: number;
  href: string;
  source:
    | 'trending'
    | 'search-empty'
    | 'related'
    | 'recent'
    | 'search'
    | 'category'
    | 'tag'
    | 'compare'
    | 'company'
    | 'magazine';
  layoutId?: string;
  /** Lists people choose from offer the comparison here; it takes the corner a ranked card uses for its rank. */
  compareSource?: ProductAttributionSource;
  children?: ReactNode;
  onClick?: () => void;
  onAuxClick?: MouseEventHandler<HTMLAnchorElement>;
};

// Home sections lay out four cards per row on wide screens and two on phones.
export const productCardGridClassName = 'grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4 lg:gap-5';

export const productCardClassName =
  'relative flex h-full min-w-0 flex-col rounded-card border border-border bg-background p-4 sm:p-5';

// The footer row keeps a fixed height so cards with and without vote counts line up with their skeleton.
export const productCardFooterClassName = 'mt-3 flex min-h-6 items-center justify-between gap-2';

export const ProductCard = ({
  product,
  rank,
  href,
  source,
  layoutId,
  onClick,
  onAuxClick,
  children,
  compareSource,
  showCategory = true,
}: ProductCardProps) => {
  const locale = useLocale();
  const category = showCategory ? product.tags[0]?.name : undefined;

  return (
    <div
      className={`group ${productCardClassName} transition-colors duration-150 hover:border-border-strong hover:bg-muted/40 has-[a:focus-visible]:border-border-strong has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/60 has-[a:focus-visible]:ring-offset-2 motion-reduce:transition-none`}
    >
      {rank !== undefined && (
        <div className="absolute right-4 top-4 sm:right-5 sm:top-5">
          <RankBadge rank={rank} size="sm" />
        </div>
      )}
      {compareSource && (
        <CompareButton
          slug={product.slug}
          name={product.name}
          source={compareSource}
          compact
          className="absolute right-3 top-3 z-10 sm:right-4 sm:top-4"
        />
      )}
      <Link
        href={href}
        className="flex-1 rounded-card focus-visible:outline-none after:absolute after:inset-0 after:rounded-card after:content-['']"
        onClick={onClick}
        onAuxClick={onAuxClick}
        {...(layoutId ? { 'data-layout-id': layoutId } : {})}
        {...{ 'data-source': source }}
      >
        <div
          style={{
            viewTransitionName: layoutId ? `product-${layoutId}` : `${source}-product-${product.slug}`,
          }}
        >
          <ProductItem
            name={product.name}
            logoUrl={product.logoUrl ?? undefined}
            logoSize="small"
            summary={product.summary ?? undefined}
            isStacked
          />
          {children}
        </div>
      </Link>
      <div className={productCardFooterClassName}>
        <div className="flex min-w-0 items-center overflow-hidden">
          {/* A card names its main category only; the full tag list lives on the detail page. */}
          {category && (
            <Chip color="filledGray" variant="square" className="min-w-0 shrink">
              {getLocalizedTag(category, locale)}
            </Chip>
          )}
        </div>
        {product.voteCount !== undefined && (
          <ProductVoteCount key={product.id} slug={product.slug} count={product.voteCount} compact hideZero />
        )}
      </div>
    </div>
  );
};

export const ProductCardSkeleton = ({
  ranked = false,
  voteCount = true,
}: {
  ranked?: boolean;
  voteCount?: boolean;
}) => (
  <div aria-hidden="true" className={productCardClassName}>
    {ranked && <Skeleton className="absolute right-4 top-4 h-5 w-4 rounded sm:right-5 sm:top-5" />}
    <div className="flex flex-1 flex-col gap-3">
      <Skeleton className="h-11 w-11 rounded-xl" />
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-5 w-3/4 rounded" />
        <Skeleton className="h-4 w-full rounded" />
      </div>
    </div>
    <div className={productCardFooterClassName}>
      <Skeleton className="h-5 w-14 rounded-md" />
      {voteCount && <Skeleton className="h-4 w-12 rounded" />}
    </div>
  </div>
);
