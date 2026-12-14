'use client';

import type { ApolloClient } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';
import {
  VisualScreenshotsBeforeOnDetailDocument,
  VisualScreenshotsOnExplorerDocument,
  type VisualScreenshotsOnExplorerQuery,
} from '@darun/provider-graphql';
import { cn, focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useEffect, useState } from 'react';
import { buildPageNavigation } from '../explorer/pageTrail';
import { VISUAL_SCREENSHOTS_PAGE_SIZE, VISUAL_SCREENSHOTS_WITH_LOOKAHEAD } from './documents';
import {
  readWitnessedResultPage,
  screenshotResultListHref,
  screenshotResultParams,
  useScreenshotResultPage,
  type ResultPage,
  type ScreenshotResultTarget,
} from './screenshotResultContext';
import {
  mapEdgeToCard,
  readScreenshotFilters,
  readScreenshotLookahead,
  screenshotFilterVariables,
} from './useScreenshotExplorer';

type ResultLinks = { previous?: ScreenshotResultTarget; next?: ScreenshotResultTarget };

function resultIds(edges: VisualScreenshotsOnExplorerQuery['visualScreenshots']['edges']) {
  return edges.flatMap(edge => {
    const card = edge?.node && mapEdgeToCard(edge.node);
    return card ? [card.id] : [];
  });
}

/**
 * The result list search of the page before or after `search`, with the same `trail` the list's own page links
 * would carry, so the list and its stored results agree on where the reader is.
 */
export function adjacentPageSearch(search: string, direction: 'previous' | 'next', cursor: string | null) {
  const params = new URLSearchParams(search);
  const navigation = buildPageNavigation('/', params, direction === 'next' ? cursor : null);
  const href = direction === 'next' ? navigation.nextHref : navigation.previousHref;
  const destination = new URLSearchParams(href?.split('?')[1] ?? '');
  if (cursor === null) destination.delete('after');
  else destination.set('after', cursor);
  return screenshotResultParams(destination).toString();
}

async function getResultLinks(
  client: ApolloClient,
  current: ResultPage,
  id: string,
  scope: string,
  signal: AbortSignal
): Promise<ResultLinks> {
  const params = new URLSearchParams(current.search);
  const after = params.get('after');
  const variables = {
    ...screenshotFilterVariables(readScreenshotFilters(params)),
    first: VISUAL_SCREENSHOTS_WITH_LOOKAHEAD,
  };
  const queryOptions = { fetchPolicy: 'no-cache', context: { queryDeduplication: false } } as const;

  async function fetchPage(cursor: string | null) {
    const { data } = await client.query({
      ...queryOptions,
      query: VisualScreenshotsOnExplorerDocument,
      variables: { ...variables, after: cursor },
    });
    const connection = data?.visualScreenshots;
    if (!connection || signal.aborted || connection.totalCount !== current.totalCount) return null;
    const edges = connection.edges.slice(0, VISUAL_SCREENSHOTS_PAGE_SIZE);
    const ids = resultIds(edges);
    if (new Set(ids).size !== ids.length) return null;
    return {
      ids,
      startCursor: edges[0]?.cursor,
      endCursor: edges.at(-1)?.cursor,
      nextId: readScreenshotLookahead(connection.edges),
    };
  }

  function matchesSnapshot(page: Pick<ResultPage, 'ids' | 'nextId'> | null, expected: ResultPage) {
    return (
      page !== null &&
      page.nextId === expected.nextId &&
      page.ids.length === expected.ids.length &&
      page.ids.every((entry, index) => entry === expected.ids[index])
    );
  }

  async function resultTarget(target: string, fallback: ResultPage): Promise<ScreenshotResultTarget | undefined> {
    const witnessed = readWitnessedResultPage(scope, target);
    if (!witnessed) return { id: target, page: fallback };

    // A reverse lookup can place the same screen in a different window if its old cursor moved.
    const witnessedAfter = new URLSearchParams(witnessed.search).get('after');
    const observed = witnessed.search === fallback.search ? fallback : await fetchPage(witnessedAfter);
    if (matchesSnapshot(observed, witnessed)) {
      return { id: target, page: witnessed };
    }
  }

  function otherPageTarget(
    direction: 'previous' | 'next',
    { ids, cursor, nextId, target }: { ids: string[]; cursor: string | null; nextId: string | null; target: string }
  ) {
    const search = adjacentPageSearch(current.search, direction, cursor);
    return resultTarget(target, { ...current, search, ids, nextId });
  }

  const page = await fetchPage(after);
  if (!page || !matchesSnapshot(page, current)) return {};

  const index = page.ids.indexOf(id);
  const previousId = page.ids[index - 1];
  const nextId = page.ids[index + 1];
  const activeIds = new Set(page.ids);
  const isAdjacentPage = (ids: string[]) =>
    ids.length > 0 && new Set(ids).size === ids.length && ids.every(entry => !activeIds.has(entry));

  async function findPrevious() {
    if (previousId) return resultTarget(previousId, current);
    if (!page?.startCursor || !after) return;
    const { data } = await client.query({
      ...queryOptions,
      query: VisualScreenshotsBeforeOnDetailDocument,
      variables: { ...variables, before: page.startCursor },
    });
    const prior = data?.visualScreenshots;
    if (signal.aborted || prior?.totalCount !== current.totalCount || prior.edges.at(-1)?.cursor !== after) return;

    const target = prior.edges.at(-1)?.node?.id;
    if (!target || target === id) return;
    const priorAfter = prior.edges.length > VISUAL_SCREENSHOTS_PAGE_SIZE ? (prior.edges[0]?.cursor ?? null) : null;
    const precedingPage = await fetchPage(priorAfter);
    const position = precedingPage?.ids.indexOf(target) ?? -1;
    if (!precedingPage || position < 0 || (precedingPage.ids[position + 1] ?? precedingPage.nextId) !== id) return;
    return otherPageTarget('previous', {
      ids: precedingPage.ids,
      cursor: priorAfter,
      nextId: precedingPage.nextId,
      target,
    });
  }

  async function findNext() {
    if (nextId) return resultTarget(nextId, current);
    if (!page?.nextId || !page.endCursor || page.endCursor === after) return;
    const next = await fetchPage(page.endCursor);
    if (next && next.ids[0] === page.nextId && isAdjacentPage(next.ids)) {
      return otherPageTarget('next', {
        ids: next.ids,
        cursor: page.endCursor,
        nextId: next.nextId,
        target: next.ids[0],
      });
    }
  }

  const [previous, next] = await Promise.all([
    findPrevious().catch(() => undefined),
    findNext().catch(() => undefined),
  ]);
  return { previous, next };
}

function resultPosition(page: ResultPage, id: string) {
  const index = page.ids.indexOf(id);
  const pageNumber = buildPageNavigation('/', new URLSearchParams(page.search), null).page;
  if (index < 0 || pageNumber === null) return null;
  return (pageNumber - 1) * VISUAL_SCREENSHOTS_PAGE_SIZE + index + 1;
}

type ResultContext = NonNullable<ReturnType<typeof useScreenshotResultPage>['context']>;

/** The search-result neighbours of `id`; `null` while they are still being found. */
export function useScreenshotResultLinks(id: string, resultKey: string | null | undefined, context: ResultContext) {
  const client = useApolloClient();
  const [found, setFound] = useState<{ key: string; links: ResultLinks } | null>(null);
  const { page, scope } = context;
  const requestKey = `${resultKey}:${id}`;

  useEffect(() => {
    const controller = new AbortController();
    void getResultLinks(client, page, id, scope, controller.signal)
      .catch(() => ({}))
      .then(links => {
        if (!controller.signal.aborted) setFound({ key: requestKey, links });
      });
    return () => controller.abort();
  }, [client, page, id, scope, requestKey]);

  return found && found.key === requestKey ? found.links : null;
}

/** Back to the list and the reader's place in it; the stage arrows step through the results. */
export function ScreenshotResultBar({
  id,
  context,
  links,
}: {
  id: string;
  context: ResultContext;
  links: ResultLinks | null;
}) {
  const { page } = context;
  const position = resultPosition(page, id);
  const total = page.totalCount.toLocaleString('ko-KR');
  return (
    <nav aria-label="목록 탐색" className="flex flex-wrap items-center gap-3" aria-busy={links === null}>
      <Link
        href={screenshotResultListHref(page.search, id)}
        className={cn(
          'inline-flex min-h-11 items-center rounded-xl border border-border bg-background px-3 text-sm font-semibold text-foreground hover:border-border-strong hover:bg-muted',
          focusRingClassName
        )}
        prefetch={false}
        scroll={false}
        data-sentry-block=""
      >
        목록으로 돌아가기
      </Link>
      <p className="text-sm text-muted-foreground tabular-nums">
        {position === null ? `전체 ${total}개` : `${position.toLocaleString('ko-KR')} / ${total}`}
      </p>
    </nav>
  );
}
