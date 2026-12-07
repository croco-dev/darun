'use client';

import { gql, NetworkStatus } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { ProductRelatedMagazinesDocument } from '@darun/provider-graphql';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useLayoutEffect, useRef, useState } from 'react';
import { magazineArticlePath, publicPath, type PublicLocale } from '../../../../lib/seo/url';

gql`
  query ProductRelatedMagazines($productId: ID!, $first: Int!, $after: String) {
    publishedMagazines(first: $first, after: $after, featuredProductId: $productId) {
      edges {
        node {
          id
          slug
          title
          summary
        }
      }
      pageInfo {
        endCursor
        hasNextPage
      }
    }
  }
`;

const pageSize = 6;
const buttonClass =
  'self-start rounded-lg border border-dark-200 px-4 py-2 text-sm font-semibold focus-visible:outline-2';

export function ProductMagazineSection({ productId, locale }: { productId: string; locale: PublicLocale }) {
  const t = useTranslations('Magazine.relatedToProduct');
  const { data, error, fetchMore, refetch, networkStatus } = useQuery(ProductRelatedMagazinesDocument, {
    variables: { productId, first: pageSize },
    fetchPolicy: 'network-only',
  });
  const [moreFailed, setMoreFailed] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const inFlight = useRef(false);
  const focusAfterLoad = useRef<{ button: HTMLButtonElement; index: number }>(null);
  const page = data?.publishedMagazines;
  const edges = page?.edges ?? [];
  const cursor = page?.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  const loadingMore = networkStatus === NetworkStatus.fetchMore;
  const retrying = networkStatus === NetworkStatus.refetch;

  useLayoutEffect(() => {
    const target = focusAfterLoad.current;
    if (!target || loadingMore || retrying || (cursor && edges.length === target.index)) return;
    focusAfterLoad.current = null;
    const { activeElement, body } = target.button.ownerDocument;
    if (activeElement !== target.button && (target.button.isConnected || activeElement !== body)) return;
    const links = list.current?.querySelectorAll('a');
    (links?.[target.index] ?? links?.[links.length - 1])?.focus();
  }, [cursor, edges.length, loadingMore, retrying]);

  const loadOlder = async (button: HTMLButtonElement) => {
    if (!cursor || inFlight.current) return;
    inFlight.current = true;
    if (button.ownerDocument.activeElement === button) focusAfterLoad.current = { button, index: edges.length };
    setMoreFailed(false);
    try {
      await fetchMore({
        variables: { after: cursor },
        updateQuery(previous, { fetchMoreResult }) {
          const next = fetchMoreResult.publishedMagazines;
          const seen = new Set(previous.publishedMagazines.edges.map(({ node }) => node.id));
          return {
            publishedMagazines: {
              ...next,
              edges: [...previous.publishedMagazines.edges, ...next.edges.filter(({ node }) => !seen.has(node.id))],
            },
          };
        },
      });
    } catch {
      focusAfterLoad.current = null;
      setMoreFailed(true);
    } finally {
      inFlight.current = false;
    }
  };

  if (!edges.length && !error && !retrying) return null;

  return (
    <section aria-labelledby="product-related-magazines" className="flex flex-col gap-4">
      <h2 id="product-related-magazines" className="text-xl font-bold tracking-tight text-dark-900">
        {t('title')}
      </h2>
      {edges.length > 0 && (
        <ul ref={list} className="grid gap-3 sm:grid-cols-2">
          {edges.map(({ node }) => (
            <li key={node.id} className="min-w-0">
              <Link
                href={publicPath(locale, magazineArticlePath(node.slug))}
                prefetch={false}
                className="flex h-full flex-col gap-1 rounded-xl border border-dark-150 bg-white p-4 break-words hover:border-dark-400 focus-visible:outline-2"
              >
                <span className="font-semibold text-dark-900">{node.title}</span>
                {node.summary && <span className="text-sm text-dark-700">{node.summary}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {(error && !edges.length) || retrying ? (
        <>
          {error && (
            <p role="status" className="text-sm text-dark-700">
              {t('failed')}
            </p>
          )}
          <button
            type="button"
            aria-disabled={retrying}
            aria-busy={retrying}
            onClick={event => {
              if (retrying) return;
              const button = event.currentTarget;
              if (button.ownerDocument.activeElement === button) focusAfterLoad.current = { button, index: 0 };
              void refetch().catch(() => {
                focusAfterLoad.current = null;
              });
            }}
            className={buttonClass}
          >
            {t(retrying ? 'loading' : 'retry')}
          </button>
        </>
      ) : (
        <>
          {moreFailed && (
            <p role="status" className="text-sm text-dark-700">
              {t('moreFailed')}
            </p>
          )}
          {cursor && (
            <button
              type="button"
              aria-disabled={loadingMore}
              aria-busy={loadingMore}
              onClick={event => void loadOlder(event.currentTarget)}
              className={buttonClass}
            >
              {t(loadingMore ? 'loading' : 'more')}
            </button>
          )}
        </>
      )}
    </section>
  );
}
