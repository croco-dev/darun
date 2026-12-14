'use client';

import { AnalyticsEvents, track } from '@darun/analytics-client';
import { Button, EmptyState } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { ProductItem } from '../../uis';
import { productCardClassName, productCardFooterClassName } from '../ProductCard/ProductCard';
import { ProductVoteCount } from '../ProductVoteCount';
import { useRankedProductList } from './useRankedProductList';

export const RankedProductList = bind(useRankedProductList, ({ products, locale }) => {
  const t = useTranslations('Ranking');

  if (products.length === 0) {
    return (
      <div data-testid="ranking-empty">
        <EmptyState
          title={t('empty.title')}
          titleAs="p"
          description={t('empty.description')}
          action={
            <Button as={Link} href={`/${locale}/search/product`} variant="shadow" color="primary" size="md">
              {t('empty.button')}
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <RankedProductGrid label={t('section.title')}>
      {products.map((product, index) => (
        <RankedProductCard key={product.id} product={product} rank={index + 1} locale={locale}>
          <ProductVoteCount slug={product.slug} count={product.voteCount} compact hideZero />
        </RankedProductCard>
      ))}
    </RankedProductGrid>
  );
});

// The overall ranking and the last-7-days ranking draw the same grid and card; only the count in the footer differs.
export function RankedProductGrid({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ol aria-label={label} className="grid w-full grid-cols-1 gap-3.5 sm:gap-4 md:grid-cols-2">
      {children}
    </ol>
  );
}

type RankedProduct = {
  name: string;
  slug: string;
  logoUrl?: string | null;
  summary?: string | null;
  tags?: readonly { name: string }[];
};

export function RankedProductCard({
  product,
  rank,
  locale,
  children,
}: {
  product: RankedProduct;
  rank: number;
  locale: string;
  children: ReactNode;
}) {
  return (
    <li
      className={`group ${productCardClassName} transition-colors duration-150 hover:border-border-strong hover:bg-muted/40 has-[a:focus-visible]:border-border-strong has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/60 has-[a:focus-visible]:ring-offset-2 motion-reduce:transition-none`}
    >
      <Link
        href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=trending`}
        onClick={() =>
          track(AnalyticsEvents.RANKED_PRODUCT_CLICKED, {
            productSlug: product.slug,
            source: 'ranking',
          })
        }
        className="flex-1 rounded-card-lg focus-visible:outline-none after:absolute after:inset-0 after:rounded-card-lg after:content-['']"
      >
        <ProductItem
          name={product.name}
          nameAs="h2"
          logoUrl={product.logoUrl ?? undefined}
          logoSize="small"
          summary={product.summary ?? undefined}
          tags={product.tags?.map(tag => tag.name)}
          rank={rank}
          isRanked
        />
      </Link>
      <div className={`${productCardFooterClassName} justify-end`}>{children}</div>
    </li>
  );
}
