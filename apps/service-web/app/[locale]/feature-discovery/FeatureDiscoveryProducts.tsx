'use client';

import { useApolloClient } from '@apollo/client/react';
import { compareProductHref } from '@darun/products-shell';
import { Button } from '@darun/ui';
import { useTranslations } from 'next-intl';
import NextLink from 'next/link';
import { useEffect, useRef, useState, type FocusEvent, type MouseEvent } from 'react';
import type { ProductsByFeatureOnDiscoveryQuery } from '../../../../../libs/__generated__/graphql';
import { Link } from '../../../i18n/navigation';
import { featureDiscoveryPageSize, productsByFeatureCriterion } from './query';

type ProductPage = ProductsByFeatureOnDiscoveryQuery['productsByFeatureCriterion'];

export function FeatureDiscoveryProducts({
  initialPage,
  criterionId,
  locale,
}: {
  initialPage: ProductPage;
  criterionId: string;
  locale: string;
}) {
  const client = useApolloClient();
  const t = useTranslations('FeatureDiscovery');
  const [additionalPages, setAdditionalPages] = useState<ProductPage[]>([]);
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const resultsList = useRef<HTMLUListElement>(null);
  const emptyPageMessage = useRef<HTMLParagraphElement>(null);
  const selectionBar = useRef<HTMLDivElement>(null);
  const nextFocusIndex = useRef<number | null>(null);
  const pages = [initialPage, ...additionalPages];
  const nextAfter = pages.at(-1)?.nextAfter;
  const receivedEmptyPage = additionalPages.at(-1)?.products.length === 0;
  const products = pages.flatMap(page => page.products);
  const [left, right] = selectedSlugs;

  useEffect(() => {
    const index = nextFocusIndex.current;
    nextFocusIndex.current = null;
    if (index !== null) {
      const nextResult = resultsList.current?.children[index]?.querySelector('a');
      (nextResult ?? emptyPageMessage.current)?.focus();
    }
  }, [additionalPages]);

  function revealFocusedControl({ target }: FocusEvent<HTMLDivElement>) {
    const bar = selectionBar.current;
    if (!bar || bar.contains(target)) return;
    const barTop = bar.getBoundingClientRect().top;
    if (barTop >= window.innerHeight) return;
    const coveredHeight = target.getBoundingClientRect().bottom - barTop;
    if (coveredHeight > 0) window.scrollBy({ top: coveredHeight + 8, behavior: 'instant' });
  }

  async function loadMore({ currentTarget }: MouseEvent<HTMLButtonElement>) {
    if (loadingMore || !nextAfter) return;
    setLoadError(false);
    setLoadingMore(true);
    try {
      const { data } = await client.query({
        query: productsByFeatureCriterion,
        variables: { criterionId, first: featureDiscoveryPageSize, after: nextAfter, locale },
        fetchPolicy: 'no-cache',
      });
      if (!data) {
        setLoadError(true);
        return;
      }
      if (document.activeElement === currentTarget) {
        nextFocusIndex.current = products.length;
      }
      setAdditionalPages(current => [...current, data.productsByFeatureCriterion]);
    } catch {
      setLoadError(true);
    } finally {
      setLoadingMore(false);
    }
  }

  function toggleComparison(slug: string) {
    setSelectedSlugs(current => {
      if (current.includes(slug)) return current.filter(item => item !== slug);
      return current.length === 2 ? current : [...current, slug];
    });
  }

  return (
    <div onFocus={revealFocusedControl} className="flex flex-col gap-4">
      <ul ref={resultsList} className="grid items-stretch gap-3 sm:grid-cols-2">
        {products.map(product => {
          const selected = selectedSlugs.includes(product.slug);
          return (
            <li
              key={product.id}
              className="flex min-w-0 flex-col items-start gap-3 rounded-card-lg border border-dark-150 p-4 wrap-anywhere"
            >
              <h3 className="font-bold text-dark-900">
                <Link href={`/products/${encodeURIComponent(product.slug)}`} className="underline underline-offset-4">
                  {product.name}
                </Link>
              </h3>
              <ul className="flex flex-1 flex-col gap-2 text-sm text-dark-700">
                {product.features.map(feature => (
                  <li key={feature.id}>
                    <p className="font-semibold">{feature.name}</p>
                    {feature.summary && <p>{feature.summary}</p>}
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                variant="contained"
                color={selected ? 'primary' : 'secondary'}
                aria-label={t('selectProduct', { name: product.name })}
                aria-pressed={selected}
                disabled={!selected && selectedSlugs.length === 2}
                onClick={() => toggleComparison(product.slug)}
              >
                {t('select')}
              </Button>
            </li>
          );
        })}
      </ul>
      {loadError && <p role="status">{t('failedMore')}</p>}
      {receivedEmptyPage && (
        <p ref={emptyPageMessage} role="status" tabIndex={-1} className="text-sm text-dark-700">
          {t('noMore')}
        </p>
      )}
      {nextAfter && (
        <div>
          <Button type="button" variant="base" aria-disabled={loadingMore} onClick={loadMore}>
            {t(loadingMore ? 'loadingMore' : loadError ? 'retry' : 'loadMore')}
          </Button>
        </div>
      )}
      <div
        ref={selectionBar}
        role="group"
        aria-label={t('compare')}
        className="sticky bottom-0 z-10 flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 border-t border-dark-150 bg-white py-1"
      >
        <p role="status" className="text-sm text-dark-700">
          {t('selectedCount', { count: selectedSlugs.length })}
        </p>
        {left && right && (
          <NextLink
            href={`${compareProductHref(locale, left, right)}#compare-field-feature-${encodeURIComponent(criterionId)}`}
            prefetch={false}
            scroll={false}
            className="inline-flex min-h-11 items-center rounded-lg bg-dark-900 px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {t('compare')}
          </NextLink>
        )}
      </div>
    </div>
  );
}
