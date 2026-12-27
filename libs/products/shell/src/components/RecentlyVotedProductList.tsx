'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { RecentlyVotedProductsOnRankingDocument } from '@darun/provider-graphql';
import { Button, EmptyState } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { ProductRow, ProductRowList, ProductRowListSkeleton } from './ProductRowList';
import { rankedProductHref, trackRankedProductClick } from './RankedProductList/RankedProductList';

gql`
  query RecentlyVotedProductsOnRanking($locale: String!) {
    recentlyVotedProducts(first: 30, locale: $locale) {
      startsAt
      endsAt
      entries {
        voteCount
        product {
          id
          name
          slug
          logoUrl
          summary
          tags {
            id
            name
          }
        }
      }
    }
  }
`;

export function RecentlyVotedProductList() {
  const t = useTranslations('Ranking.recent');
  const locale = useLocale();
  const format = useFormatter();
  const { data, loading, error, refetch } = useQuery(RecentlyVotedProductsOnRankingDocument, {
    variables: { locale },
    fetchPolicy: 'no-cache',
  });
  const ranking = data?.recentlyVotedProducts;

  if (loading) {
    return (
      <div role="status">
        <span className="sr-only">{t('loading')}</span>
        <ProductRowListSkeleton rows={6} ranked />
      </div>
    );
  }

  if (error || !ranking) {
    return (
      <EmptyState
        tone="error"
        title={t('error')}
        action={
          <Button
            variant="shadow"
            color="secondary"
            size="sm"
            onClick={event => {
              event.currentTarget.closest<HTMLElement>('[tabindex="-1"]')?.focus({ preventScroll: true });
              void refetch().catch(() => {});
            }}
          >
            {t('retry')}
          </Button>
        }
      />
    );
  }

  const period = format.dateTimeRange(new Date(ranking.startsAt), new Date(ranking.endsAt), {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Seoul',
  });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t('period', { period })}</p>
      {ranking.entries.length === 0 ? (
        <EmptyState
          size="inline"
          title={t('empty')}
          action={
            <Button as={Link} href={`/${locale}/ranking`} variant="shadow" color="secondary" size="sm">
              {t('back')}
            </Button>
          }
        />
      ) : (
        <ProductRowList ordered label={t('title')}>
          {ranking.entries.map(({ product, voteCount }, index) => (
            <ProductRow
              key={product.id}
              product={product}
              rank={index + 1}
              compareSource="trending"
              href={rankedProductHref(locale, product.slug)}
              onClick={() => trackRankedProductClick(product.slug)}
              trailing={
                <span className="whitespace-nowrap text-xs font-medium tabular-nums text-muted-foreground">
                  {t('votes', { count: voteCount })}
                </span>
              }
            />
          ))}
        </ProductRowList>
      )}
    </div>
  );
}
