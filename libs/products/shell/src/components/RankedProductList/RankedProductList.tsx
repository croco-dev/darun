'use client';

import { AnalyticsEvents, track } from '@darun/analytics-client';
import { Button, EmptyState, TrendingUp } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import { ProductItem } from '../../uis';
import { productCardClassName, productCardFooterClassName } from '../ProductCard/ProductCard';
import { ProductVoteCount } from '../ProductVoteCount';
import { useRankedProductList } from './useRankedProductList';

export const RankedProductList = bind(useRankedProductList, ({ products, locale }) => {
  const t = useTranslations('Ranking');

  if (products.length === 0) {
    return (
      <div data-testid="ranking-empty" className="rounded-card-lg border border-dashed border-border bg-muted/50">
        <EmptyState
          icon={<TrendingUp size={20} className="shrink-0" aria-hidden="true" />}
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
    <div
      role="group"
      aria-label={t('section.title')}
      className="grid w-full grid-cols-1 gap-3.5 sm:gap-4 md:grid-cols-2"
    >
      {products.map((product, index) => {
        const rank = index + 1;

        return (
          <div
            key={product.id}
            className={`group ${productCardClassName} transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:shadow-card-hover has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/60 has-[a:focus-visible]:ring-offset-2 active:translate-y-0 motion-reduce:transform-none motion-reduce:transition-none`}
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
              <div
                style={{
                  viewTransitionName: `ranking-product-${product.slug}`,
                }}
              >
                <ProductItem
                  name={product.name}
                  logoUrl={product.logoUrl}
                  logoSize="small"
                  summary={product.summary}
                  tags={product.tags.map(tag => tag.name)}
                  rank={rank}
                  isRanked
                />
              </div>
            </Link>
            <div className={`${productCardFooterClassName} justify-end`}>
              <ProductVoteCount slug={product.slug} count={product.voteCount} compact />
            </div>
          </div>
        );
      })}
    </div>
  );
});
