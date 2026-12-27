'use client';

import { AnalyticsEvents, track } from '@darun/analytics-client';
import { Button, EmptyState } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import { ProductRow, ProductRowList } from '../ProductRowList';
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

  // The overall order also weighs how recently a service was added, so a vote count beside the rank would
  // contradict it; the last-7-days tab, where votes decide the order, shows the count.
  return (
    <ProductRowList ordered label={t('section.title')}>
      {products.map((product, index) => (
        <ProductRow
          key={product.id}
          product={product}
          rank={index + 1}
          compareSource="trending"
          href={rankedProductHref(locale, product.slug)}
          onClick={() => trackRankedProductClick(product.slug)}
        />
      ))}
    </ProductRowList>
  );
});

export const rankedProductHref = (locale: string, slug: string) =>
  `/${locale}/products/${encodeURIComponent(slug)}?from=trending`;

export const trackRankedProductClick = (productSlug: string) =>
  track(AnalyticsEvents.RANKED_PRODUCT_CLICKED, { productSlug, source: 'ranking' });
