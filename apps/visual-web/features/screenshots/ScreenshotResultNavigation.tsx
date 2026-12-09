'use client';

import type { ApolloClient } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';
import {
  VisualScreenshotsBeforeOnDetailDocument,
  VisualScreenshotsOnExplorerDocument,
  type VisualScreenshotsOnExplorerQuery,
} from '@darun/provider-graphql';
import { Link } from '@darun/utils-router';
import { useEffect, useState } from 'react';
import { buildPageNavigation } from '../explorer/pageTrail';
import { VISUAL_SCREENSHOTS_PAGE_SIZE, VISUAL_SCREENSHOTS_WITH_LOOKAHEAD } from './documents';
import {
  readWitnessedResultPage,
  screenshotResultListHref,
  screenshotResultParams,
  useScreenshotResultLink,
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

const linkClassName =
  'inline-flex min-h-11 items-center rounded-md border border-dark-150 bg-white px-3 text-sm font-medium text-dark-900 hover:bg-surface-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60';

function ResultLink({ target, label, scope }: { target: ScreenshotResultTarget; label: string; scope: string }) {
  const link = useScreenshotResultLink(`/screenshots/${encodeURIComponent(target.id)}`, target.page, { scope });
  return (
    <Link {...link} className={linkClassName}>
      {label}
    </Link>
  );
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

export function ScreenshotResultBar({
  id,
  context,
  links,
}: {
  id: string;
  context: ResultContext;
  links: ResultLinks | null;
}) {
  const { page, scope } = context;
  return (
    <nav aria-label="검색 결과 탐색" className="flex flex-wrap items-center gap-2" aria-busy={links === null}>
      <Link
        href={screenshotResultListHref(page.search, id)}
        className={linkClassName}
        prefetch={false}
        scroll={false}
        data-sentry-block=""
      >
        결과로 돌아가기
      </Link>
      {links?.previous && <ResultLink target={links.previous} label="이전 화면" scope={scope} />}
      {links?.next && <ResultLink target={links.next} label="다음 화면" scope={scope} />}
    </nav>
  );
}

function ResultNavigation({
  id,
  resultKey,
  context,
}: {
  id: string;
  resultKey?: string | null;
  context: ResultContext;
}) {
  return <ScreenshotResultBar id={id} context={context} links={useScreenshotResultLinks(id, resultKey, context)} />;
}

export function ScreenshotResultNavigation({ id }: { id: string }) {
  const { key, context } = useScreenshotResultPage(id);
  return context ? <ResultNavigation id={id} resultKey={key} context={context} /> : null;
}
