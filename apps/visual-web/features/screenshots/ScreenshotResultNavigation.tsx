'use client';

import type { ApolloClient } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';
import { VisualScreenshotsOnExplorerDocument } from '@darun/provider-graphql';
import { Link, useSearchParams } from '@darun/utils-router';
import { useEffect, useMemo, useState } from 'react';
import { VISUAL_SCREENSHOTS_PAGE_SIZE } from './documents';
import {
  readScreenshotResultPage,
  screenshotResultDetailHref,
  screenshotResultListHref,
  type ResultPage,
} from './screenshotResultContext';
import { mapEdgeToCard, readScreenshotFilters, screenshotFilterVariables } from './useScreenshotExplorer';

type ResultLinks = { previous?: string; next?: string };

async function getResultLinks(
  client: ApolloClient,
  current: ResultPage,
  id: string,
  signal: AbortSignal
): Promise<ResultLinks> {
  const params = new URLSearchParams(current.search);
  const after = params.get('after');
  const previousHint = params.get('previous');
  const variables = screenshotFilterVariables(readScreenshotFilters(params));

  async function fetchPage(cursor: string | null) {
    if (signal.aborted) return null;
    const { data } = await client.query({
      query: VisualScreenshotsOnExplorerDocument,
      variables: { ...variables, first: VISUAL_SCREENSHOTS_PAGE_SIZE, after: cursor },
      fetchPolicy: 'no-cache',
      context: { queryDeduplication: false },
    });
    const connection = data?.visualScreenshots;
    if (!connection || signal.aborted || connection.totalCount !== current.totalCount) return null;
    const ids = connection.edges.flatMap(edge => {
      const card = edge?.node && mapEdgeToCard(edge.node);
      return card ? [card.id] : [];
    });
    if (new Set(ids).size !== ids.length) return null;
    return {
      ids,
      nextCursor: connection.pageInfo.hasNextPage ? (connection.pageInfo.endCursor ?? null) : null,
    };
  }

  function otherPageHref(ids: string[], cursor: string | null, priorCursor: string | null | undefined, target: string) {
    const destination = new URLSearchParams(current.search);
    destination.delete('after');
    destination.delete('previous');
    if (cursor !== null) {
      destination.set('after', cursor);
      if (priorCursor !== undefined) destination.set('previous', priorCursor ?? '');
    }
    return screenshotResultDetailHref(target, { ...current, search: destination.toString(), ids });
  }

  const page = await fetchPage(after);
  if (!page || page.ids.length !== current.ids.length || page.ids.some((entry, i) => entry !== current.ids[i])) {
    return {};
  }

  const index = page.ids.indexOf(id);
  const previousId = page.ids[index - 1];
  const nextId = page.ids[index + 1];
  const activeIds = new Set(page.ids);
  const isAdjacentPage = (ids: string[]) => ids.length > 0 && ids.every(entry => !activeIds.has(entry));

  async function findPrevious() {
    if (previousId) return screenshotResultDetailHref(previousId, current);
    if (after === null) return;
    if (previousHint !== null && previousHint !== after) {
      const prior = await fetchPage(previousHint || null);
      if (prior?.nextCursor === after && isAdjacentPage(prior.ids)) {
        return otherPageHref(prior.ids, previousHint || null, undefined, prior.ids[prior.ids.length - 1]);
      }
      return;
    }

    // A shared result-page URL may have an after cursor but no earlier page hint.
    let cursor: string | null = null;
    let priorCursor: string | null = null;
    const seen = new Set<string | null>([cursor]);
    let remaining = current.totalCount;
    while (!signal.aborted && remaining > 0) {
      const prior = await fetchPage(cursor);
      if (!prior?.nextCursor || seen.has(prior.nextCursor)) return;
      remaining -= Math.max(1, prior.ids.length);
      if (prior.nextCursor === after) {
        if (isAdjacentPage(prior.ids)) {
          return otherPageHref(prior.ids, cursor, priorCursor, prior.ids[prior.ids.length - 1]);
        }
        return;
      }
      seen.add(prior.nextCursor);
      priorCursor = cursor;
      cursor = prior.nextCursor;
    }
  }

  async function findNext() {
    if (nextId) return screenshotResultDetailHref(nextId, current);
    if (!page?.nextCursor || page.nextCursor === after || page.nextCursor === previousHint) return;
    const next = await fetchPage(page.nextCursor);
    if (next && isAdjacentPage(next.ids)) {
      return otherPageHref(next.ids, page.nextCursor, after, next.ids[0]);
    }
  }

  const [previous, next] = await Promise.all([
    findPrevious().catch(() => undefined),
    findNext().catch(() => undefined),
  ]);
  return { previous, next };
}

function Navigation({ page, id }: { page: ResultPage; id: string }) {
  const client = useApolloClient();
  const [links, setLinks] = useState<ResultLinks | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void getResultLinks(client, page, id, controller.signal)
      .catch(() => ({}))
      .then(result => {
        if (!controller.signal.aborted) setLinks(result);
      });
    return () => controller.abort();
  }, [client, page, id]);

  const linkClassName =
    'inline-flex min-h-11 items-center rounded-md border border-dark-150 bg-white px-3 text-sm font-medium text-dark-900 hover:bg-surface-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60';
  return (
    <nav aria-label="검색 결과 탐색" className="flex flex-wrap items-center gap-2" aria-busy={links === null}>
      <Link href={screenshotResultListHref(page.search, id)} className={linkClassName} prefetch={false} scroll={false}>
        결과로 돌아가기
      </Link>
      {links?.previous && (
        <Link href={links.previous} className={linkClassName} prefetch={false}>
          이전 화면
        </Link>
      )}
      {links?.next && (
        <Link href={links.next} className={linkClassName} prefetch={false}>
          다음 화면
        </Link>
      )}
    </nav>
  );
}

export function ScreenshotResultNavigation({ id }: { id: string }) {
  const raw = useSearchParams()?.get('results');
  const page = useMemo(() => (raw ? readScreenshotResultPage(raw, id) : null), [raw, id]);
  return page ? <Navigation key={raw} page={page} id={id} /> : null;
}
