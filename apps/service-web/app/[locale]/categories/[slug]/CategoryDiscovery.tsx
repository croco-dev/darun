'use client';

import { useApolloClient } from '@apollo/client/react';
import { Button, buttonVariants } from '@darun/ui';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useId, useRef, useState, useSyncExternalStore } from 'react';
import { graphql } from '../../../../../../libs/__generated__/gql';
import type { CategoryDiscoveryCandidateQuery } from '../../../../../../libs/__generated__/graphql';

const categoryDiscoveryCandidate = graphql(`
  query CategoryDiscoveryCandidate($slug: String!, $locale: String!, $after: String) {
    productsByCategory(slug: $slug, locale: $locale, first: 1, after: $after) {
      edges {
        cursor
        node {
          name
          slug
          summary
        }
      }
    }
  }
`);

type Candidate = CategoryDiscoveryCandidateQuery['productsByCategory']['edges'][number];
type DiscoveryResult = { state: 'idle' | 'empty' | 'complete' } | { state: 'candidate'; candidate: Candidate };

const readyAction = {
  idle: 'start',
  candidate: 'next',
  empty: 'restart',
  complete: 'restart',
} as const;

const subscribeToHydration = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export function CategoryDiscovery({ slug }: Readonly<{ slug: string }>) {
  const t = useTranslations('category.discovery');
  const locale = useLocale();
  const client = useApolloClient();
  const headingId = useId();
  const primaryAction = useRef<HTMLButtonElement>(null);
  const interactive = useSyncExternalStore(subscribeToHydration, getClientSnapshot, getServerSnapshot);
  const inFlight = useRef(false);
  const [result, setResult] = useState<DiscoveryResult>({ state: 'idle' });
  const [requestState, setRequestState] = useState<'idle' | 'loading' | 'error'>('idle');
  const candidate = result.state === 'candidate' ? result.candidate : undefined;
  const loading = requestState === 'loading';
  const failed = requestState === 'error';

  async function advance() {
    if (inFlight.current) return;
    inFlight.current = true;
    setRequestState('loading');
    try {
      const { data } = await client.query({
        query: categoryDiscoveryCandidate,
        variables: { slug, locale, after: candidate?.cursor },
        fetchPolicy: 'no-cache',
      });
      if (!data) throw new Error('Category discovery response had no data');
      const next = data.productsByCategory.edges[0];
      setResult(next ? { state: 'candidate', candidate: next } : { state: candidate ? 'complete' : 'empty' });
      setRequestState('idle');
    } catch {
      setRequestState('error');
    } finally {
      inFlight.current = false;
    }
  }

  const reachedEnd = result.state === 'empty' || result.state === 'complete';
  const resultMessage = reachedEnd ? t(result.state) : candidate?.node.name;
  const loadingLabel = t('loading');
  const statusMessage = { idle: resultMessage, loading: loadingLabel, error: undefined }[requestState];
  const actionLabel = { idle: t(readyAction[result.state]), loading: loadingLabel, error: t('retry') }[requestState];

  return (
    <section aria-labelledby={headingId} className="rounded-2xl border border-dark-150 bg-surface-50/50 p-4 sm:p-6">
      <h2 id={headingId} className="text-base font-bold text-dark-900">
        {t('heading')}
      </h2>
      <output className={reachedEnd && requestState === 'idle' ? 'mt-2 block text-sm text-dark-700' : 'sr-only'}>
        {statusMessage}
      </output>
      {candidate && (
        <div className="mt-3 space-y-1 rounded-xl border border-dark-150 bg-white p-4 [overflow-wrap:anywhere]">
          <h3 className="font-semibold text-dark-900">
            <Link
              href={`/${locale}/products/${encodeURIComponent(candidate.node.slug)}?from=category`}
              className="underline-offset-4 hover:underline focus-visible:outline-2"
            >
              {candidate.node.name}
            </Link>
          </h3>
          {candidate.node.summary && <p className="text-sm text-dark-700">{candidate.node.summary}</p>}
        </div>
      )}
      {failed && (
        <p role="alert" className="mt-2 text-sm text-dark-700">
          {t('error')}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          ref={primaryAction}
          type="button"
          disabled={!interactive}
          aria-disabled={loading || undefined}
          className={buttonVariants({ variant: 'shadow', color: 'secondary' })}
          onClick={advance}
        >
          {actionLabel}
        </button>
        {candidate && !failed && (
          <Button
            type="button"
            variant="text"
            aria-disabled={loading}
            onClick={() => {
              if (inFlight.current) return;
              primaryAction.current?.focus();
              void advance();
            }}
          >
            {t('known')}
          </Button>
        )}
      </div>
    </section>
  );
}
