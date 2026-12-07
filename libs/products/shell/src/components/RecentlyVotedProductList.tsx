'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { RecentlyVotedProductsOnRankingDocument } from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { ProductItem } from '../uis';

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

  if (loading) return <output className="block">{t('loading')}</output>;

  if (error || !ranking) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert">{t('error')}</p>
        <Button
          variant="contained"
          color="secondary"
          size="sm"
          onClick={event => {
            event.currentTarget.closest<HTMLElement>('[tabindex="-1"]')?.focus({ preventScroll: true });
            void refetch().catch(() => {});
          }}
        >
          {t('retry')}
        </Button>
      </div>
    );
  }

  const period = format.dateTimeRange(new Date(ranking.startsAt), new Date(ranking.endsAt), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Seoul',
    timeZoneName: 'short',
  });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-dark-600">{t('period', { period })}</p>
      {ranking.entries.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-dark-200 bg-surface-50 px-6 py-12 text-center text-dark-700">
          {t('empty')}
        </p>
      ) : (
        <ol className="grid min-w-0 list-decimal grid-cols-1 gap-4 marker:text-transparent md:grid-cols-2">
          {ranking.entries.map(({ product, voteCount }, index) => (
            <li key={product.id} className="min-w-0">
              <Link
                href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=trending`}
                className="group flex h-full flex-col gap-3 rounded-card-lg border border-dark-150 bg-white p-4 shadow-card hover:border-dark-400 focus-visible:outline-2 focus-visible:outline-offset-2 sm:p-5"
              >
                <ProductItem
                  name={product.name}
                  nameAs="h2"
                  logoUrl={product.logoUrl}
                  summary={product.summary}
                  rank={index + 1}
                  isRanked
                />
                <p className="text-sm font-semibold tabular-nums text-dark-800">{t('votes', { count: voteCount })}</p>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
