'use client';

import { gql, NetworkStatus } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { buttonVariants, cn, EmptyState, focusRingClassName, SectionHeader } from '@darun/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useLayoutEffect, useRef, useState } from 'react';
import { ProductRelatedMagazinesDocument } from '../../../../../../libs/__generated__/graphql';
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
// Native buttons keep the retry focus bookkeeping simple; they take the shared secondary button look.
const buttonClass = cn(
  buttonVariants({ variant: 'shadow', color: 'secondary' }),
  'self-start min-h-10 pointer-fine:min-h-0'
);

export function ProductMagazineSection({ productId, locale }: Readonly<{ productId: string; locale: PublicLocale }>) {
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
      <SectionHeader id="product-related-magazines" title={t('title')} />
      {edges.length > 0 && (
        <ul ref={list} className="grid gap-3 sm:grid-cols-2">
          {edges.map(({ node }) => (
            <li key={node.id} className="min-w-0">
              <Link
                href={publicPath(locale, magazineArticlePath(node.slug))}
                prefetch={false}
                className={`${focusRingClassName} flex h-full flex-col gap-1 rounded-card border border-border bg-background p-4 break-words hover:border-border-strong`}
              >
                <span className="font-semibold text-foreground">{node.title}</span>
                {node.summary && <span className="text-sm text-muted-foreground">{node.summary}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {(error && !edges.length) || retrying ? (
        <>
          {/* The retry button stays outside the message so it keeps focus when the message clears during a retry. */}
          {error && <EmptyState tone="error" title={t('failed')} />}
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
          {moreFailed && <EmptyState tone="error" title={t('moreFailed')} />}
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
