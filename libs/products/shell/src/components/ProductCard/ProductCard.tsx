'use client';

import { Skeleton } from '@darun/ui';
import { Link } from '@darun/utils-router';
import type { MouseEventHandler, ReactNode } from 'react';
import { ProductItem, ProductTags, RankBadge } from '../../uis';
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
  rank?: number;
  href: string;
  source: 'trending' | 'search-empty' | 'related' | 'recent' | 'search' | 'category' | 'tag' | 'compare' | 'company';
  layoutId?: string;
  children?: ReactNode;
  onClick?: () => void;
  onAuxClick?: MouseEventHandler<HTMLAnchorElement>;
};

export const productCardClassName =
  'relative flex h-full min-w-0 flex-col rounded-card-lg border border-border bg-background p-4 shadow-card sm:p-5';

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
}: ProductCardProps) => {
  const tags = product.tags.map(tag => tag.name);

  return (
    <div
      className={`group ${productCardClassName} transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:shadow-card-hover has-[a:focus-visible]:-translate-y-0.5 has-[a:focus-visible]:border-border-strong has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/60 has-[a:focus-visible]:ring-offset-2 active:translate-y-0 motion-reduce:transform-none motion-reduce:transition-none`}
    >
      {rank !== undefined && (
        <div className="absolute right-3.5 top-3.5 sm:right-4 sm:top-4">
          <RankBadge rank={rank} size="sm" />
        </div>
      )}
      <Link
        href={href}
        className="flex-1 rounded-card-lg focus-visible:outline-none after:absolute after:inset-0 after:rounded-card-lg after:content-['']"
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
        <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
          {tags.length > 0 && <ProductTags tags={tags} maxTagItems={1} />}
        </div>
        {product.voteCount !== undefined && (
          <ProductVoteCount key={product.id} slug={product.slug} count={product.voteCount} compact />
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
    {ranked && <Skeleton className="absolute right-3.5 top-3.5 h-6 w-6 rounded-lg sm:right-4 sm:top-4" />}
    <div className="flex flex-1 flex-col gap-3">
      <Skeleton className="h-12 w-12 rounded-xl" />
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
