'use client';

import { useApolloClient } from '@apollo/client/react';
import { ProductRow, ProductRowList } from '@darun/products-shell';
import { Button, EmptyState } from '@darun/ui';
import { useExpandedList } from '@darun/utils-router';
import { useTranslations } from 'next-intl';
import { type MouseEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { RecentProductsForArchiveQuery } from '../../../../../libs/__generated__/graphql';
import { Link } from '../../../i18n/navigation';
import { RECENT_ARCHIVE_PAGE_SIZE, recentProductsForArchive } from './query';

type ProductPage = RecentProductsForArchiveQuery['recentProductsPage'];
type Product = ProductPage['products'][number];

const seoulCalendar = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric' });

// Services are grouped by the Korean calendar month they were published in.
function seoulMonthKey(publishedAt: string) {
  const parts = Object.fromEntries(
    seoulCalendar.formatToParts(new Date(publishedAt)).map(({ type, value }) => [type, value])
  );
  return Date.UTC(Number(parts['year']), Number(parts['month']) - 1, 1);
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
  const months = new Map<number, Product[]>();
  const seen = new Set<string>();
  for (const { products } of pages) {
    for (const product of products) {
      if (seen.has(product.id)) continue;
      if (!product.publishedAt) throw new Error('Recent product is missing its publication date');
      seen.add(product.id);
      const month = seoulMonthKey(product.publishedAt);
      const group = months.get(month) ?? [];
      group.push(product);
      months.set(month, group);
    }
  }

  const rememberPage = useExpandedList<ProductPage>({
    list: `recent:${locale}`,
    firstCursor: initialPage.nextCursor,
    rowCount: seen.size,
    restore: setAdditionalPages,
  });

  const monthFormat = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', timeZone: 'UTC' });
  const dayFormat = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'Asia/Seoul' });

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
      rememberPage(page, new Set([...seen, ...page.products.map(product => product.id)]).size);
    } catch {
      flushSync(() => {
        setFailed(true);
        setLoading(false);
      });
    } finally {
      inFlight.current = false;
    }
  };

  if (months.size === 0)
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
      {[...months].map(([month, products]) => (
        <section key={month} aria-labelledby={`month-${month}`} className="flex flex-col gap-3">
          <h2 id={`month-${month}`} className="text-base font-bold text-foreground">
            {monthFormat.format(month)}
          </h2>
          <ProductRowList label={monthFormat.format(month)}>
            {products.map(product => (
              <ProductRow
                key={product.id}
                product={product}
                nameAs="h3"
                href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=recent`}
                trailing={
                  product.publishedAt && (
                    <time
                      dateTime={product.publishedAt}
                      className="whitespace-nowrap text-xs font-medium tabular-nums text-muted-foreground"
                    >
                      {dayFormat.format(new Date(product.publishedAt))}
                    </time>
                  )
                }
                itemRef={item => {
                  if (item && focusProduct.current === product.id) {
                    focusProduct.current = null;
                    item.querySelector('a')?.focus();
                  }
                }}
              />
            ))}
          </ProductRowList>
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
