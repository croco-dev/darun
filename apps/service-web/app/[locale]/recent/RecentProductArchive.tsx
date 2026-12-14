'use client';

import { useApolloClient } from '@apollo/client/react';
import { ProductCard } from '@darun/products-shell';
import { Button, EmptyState } from '@darun/ui';
import { useTranslations } from 'next-intl';
import { type MouseEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { RecentProductsForArchiveQuery } from '../../../../../libs/__generated__/graphql';
import { Link } from '../../../i18n/navigation';
import { RECENT_ARCHIVE_PAGE_SIZE, recentProductsForArchive } from './query';

type ProductPage = RecentProductsForArchiveQuery['recentProductsPage'];
type Product = ProductPage['products'][number];

const seoulCalendar = new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

function startOfSeoulWeek(publishedAt: string) {
  const parts = Object.fromEntries(
    seoulCalendar.formatToParts(new Date(publishedAt)).map(({ type, value }) => [type, value])
  );
  // Represent the Korean calendar date at midnight UTC to do day-of-week arithmetic.
  const monday = new Date(Date.UTC(Number(parts['year']), Number(parts['month']) - 1, Number(parts['day'])));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.getTime();
}

export function RecentProductArchive({ locale, initialPage }: { locale: string; initialPage: ProductPage }) {
  const t = useTranslations('recentArchive');
  const home = useTranslations('home.recent');
  const client = useApolloClient();
  const [additionalPages, setAdditionalPages] = useState<ProductPage[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  const focusProduct = useRef<string>(null);
  const pages = [initialPage, ...additionalPages];
  const cursor = pages.at(-1)?.nextCursor;
  const weeks = new Map<number, Product[]>();
  const seen = new Set<string>();
  for (const { products } of pages) {
    for (const product of products) {
      if (seen.has(product.id)) continue;
      if (!product.publishedAt) throw new Error('Recent product is missing its publication date');
      seen.add(product.id);
      const week = startOfSeoulWeek(product.publishedAt);
      const group = weeks.get(week) ?? [];
      group.push(product);
      weeks.set(week, group);
    }
  }

  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });

  const loadMore = async (event: MouseEvent<HTMLButtonElement>) => {
    if (!cursor || inFlight.current) return;
    const button = event.currentTarget;
    inFlight.current = true;
    setLoading(true);
    setFailed(false);
    try {
      const { data } = await client.query({
        query: recentProductsForArchive,
        variables: { first: RECENT_ARCHIVE_PAGE_SIZE, locale, after: cursor },
        fetchPolicy: 'no-cache',
      });
      const page = data?.recentProductsPage;
      if (!page || page.products.some(product => !product.publishedAt)) throw new Error('Invalid recent product page');
      // Commit the new cursor and focus handoff before another keyboard activation can arrive.
      flushSync(() => {
        if (button.ownerDocument.activeElement === button) {
          const firstNewProduct = page.products.find(product => !seen.has(product.id));
          focusProduct.current = firstNewProduct?.id ?? (page.nextCursor ? null : ([...seen].at(-1) ?? null));
        }
        setAdditionalPages(previous => [...previous, page]);
        setLoading(false);
      });
    } catch {
      flushSync(() => {
        setFailed(true);
        setLoading(false);
      });
    } finally {
      inFlight.current = false;
    }
  };

  if (weeks.size === 0)
    return (
      <EmptyState
        size="inline"
        title={home('empty')}
        action={
          <Button as={Link} href="/ranking" variant="shadow" color="secondary">
            {t('browseRanking')}
          </Button>
        }
      />
    );

  return (
    <>
      {[...weeks].map(([week, products]) => (
        <section key={week} aria-labelledby={`week-${week}`} className="flex flex-col gap-4">
          <h2 id={`week-${week}`} className="text-lg font-bold text-foreground">
            {t('weekOf', { date: dateFormat.format(week) })}
          </h2>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 lg:gap-5">
            {products.map(product => (
              <li
                key={product.id}
                className="min-w-0"
                ref={item => {
                  if (item && focusProduct.current === product.id) {
                    focusProduct.current = null;
                    item.querySelector('a')?.focus();
                  }
                }}
              >
                <ProductCard
                  product={product}
                  href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=recent`}
                  source="recent"
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {failed && <EmptyState tone="error" title={t('loadMoreFailed')} />}
      {cursor && (
        <Button
          variant="shadow"
          color="secondary"
          onClick={loadMore}
          aria-disabled={loading}
          aria-busy={loading}
          className="self-center"
        >
          {loading ? t('loadingMore') : t('loadMore')}
        </Button>
      )}
    </>
  );
}
