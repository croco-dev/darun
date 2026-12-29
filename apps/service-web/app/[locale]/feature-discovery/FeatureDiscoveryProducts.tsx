'use client';

import { useApolloClient } from '@apollo/client/react';
import { CompareButton } from '@darun/products-shell';
import { Button, EmptyState, focusRingClassName } from '@darun/ui';
import { useExpandedList } from '@darun/utils-router';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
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
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const resultsList = useRef<HTMLUListElement>(null);
  const emptyPageMessage = useRef<HTMLParagraphElement>(null);
  const nextFocusIndex = useRef<number | null>(null);
  const pages = [initialPage, ...additionalPages];
  const nextAfter = pages.at(-1)?.nextAfter;
  const receivedEmptyPage = additionalPages.at(-1)?.products.length === 0;
  const products = pages.flatMap(page => page.products);
  const rememberPage = useExpandedList<ProductPage>({
    list: `feature:${locale}:${criterionId}`,
    firstCursor: initialPage.nextAfter,
    rowCount: products.length,
    restore: setAdditionalPages,
  });

  useEffect(() => {
    const index = nextFocusIndex.current;
    nextFocusIndex.current = null;
    if (index !== null) {
      const nextResult = resultsList.current?.children[index]?.querySelector('a');
      (nextResult ?? emptyPageMessage.current)?.focus();
    }
  }, [additionalPages]);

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
      const page = data.productsByFeatureCriterion;
      setAdditionalPages(current => [...current, page]);
      rememberPage(page, products.length + page.products.length);
    } catch {
      setLoadError(true);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ul ref={resultsList} className="grid items-stretch gap-3 sm:grid-cols-2">
        {products.map(product => (
          <li
            key={product.id}
            className="flex min-w-0 flex-col items-start gap-3 rounded-card-lg border border-border p-4 wrap-anywhere"
          >
            <h3 className="font-bold text-foreground">
              <Link
                href={`/products/${encodeURIComponent(product.slug)}?from=feature-discovery`}
                className={`${focusRingClassName} rounded-sm underline underline-offset-4`}
              >
                {product.name}
              </Link>
            </h3>
            <ul className="flex flex-1 flex-col gap-2 text-sm text-muted-foreground">
              {product.features.map(feature => (
                <li key={feature.id}>
                  <p className="font-semibold">{feature.name}</p>
                  {feature.summary && <p>{feature.summary}</p>}
                </li>
              ))}
            </ul>
            <CompareButton slug={product.slug} name={product.name} />
          </li>
        ))}
      </ul>
      {loadError && <EmptyState tone="error" title={t('failedMore')} />}
      {receivedEmptyPage && (
        <p ref={emptyPageMessage} role="status" tabIndex={-1} className="text-sm text-muted-foreground">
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
    </div>
  );
}
