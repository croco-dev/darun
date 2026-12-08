'use client';

import { ChevronRight } from '@darun/ui';
import { Link } from '@darun/utils-router';
import type { MouseEventHandler } from 'react';
import { ProductItem, RankBadge } from '../../uis';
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
  onClick?: () => void;
  onAuxClick?: MouseEventHandler<HTMLAnchorElement>;
};

export const ProductCard = ({ product, rank, href, source, layoutId, onClick, onAuxClick }: ProductCardProps) => {
  return (
    <div className="flex h-full min-w-0 flex-col gap-2">
      <Link
        href={href}
        className="group relative block h-full focus-visible:outline-none"
        onClick={onClick}
        onAuxClick={onAuxClick}
        {...(layoutId ? { 'data-layout-id': layoutId } : {})}
        {...{ 'data-source': source }}
      >
        <div className="relative flex h-full flex-col justify-between rounded-card-lg border border-dark-150/90 bg-white p-4 shadow-card transition-all duration-200 ease-out group-hover:-translate-y-0.5 group-hover:border-dark-300 group-hover:shadow-card-hover group-focus-visible:-translate-y-0.5 group-focus-visible:border-dark-300 group-focus-visible:shadow-card-hover group-focus-visible:ring-2 group-focus-visible:ring-dark-900/60 group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-white active:translate-y-0 active:scale-[0.99] motion-reduce:transform-none motion-reduce:transition-none sm:p-5">
          {rank !== undefined && (
            <div className="absolute right-3.5 top-3.5 z-10 sm:right-4 sm:top-4">
              <RankBadge rank={rank} size="sm" />
            </div>
          )}
          <div
            className="flex-1"
            style={{
              viewTransitionName: layoutId ? `product-${layoutId}` : `${source}-product-${product.slug}`,
            }}
          >
            <ProductItem
              name={product.name}
              logoUrl={product.logoUrl ?? undefined}
              logoSize="small"
              summary={product.summary ?? undefined}
              tags={product.tags.map(tag => tag.name)}
              tagVariant="square"
              maxTagItems={1}
              isStacked
              footerRight={
                <span className="inline-flex shrink-0 items-center text-dark-300 transition-colors duration-200 ease-out group-hover:text-dark-700">
                  <ChevronRight size={15} aria-hidden="true" className="shrink-0" />
                </span>
              }
            />
          </div>
        </div>
      </Link>
      {product.voteCount !== undefined && (
        <ProductVoteCount key={product.id} slug={product.slug} count={product.voteCount} />
      )}
    </div>
  );
};
