'use client';

import { useApolloClient } from '@apollo/client/react';
import {
  MyVisualSavedFlowsDocument,
  type MyVisualSavedFlowsQuery,
  MyVisualSavedScreenshotsDocument,
  type MyVisualSavedScreenshotsQuery,
  type VisualFlowType,
  type VisualPlatform,
  type VisualScreenType,
} from '@darun/provider-graphql';
import { useNavigate, useSearchParams } from '@darun/utils-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { buildPageNavigation, firstPageHref } from '../explorer/pageTrail';
import type { ExplorerPagination } from '../explorer/useExplorerQuery';
import { resolveVisualFlowType, resolveVisualPlatform } from '../explorer/visualTaxonomy';
import type { FlowCard } from '../flows/useFlowExplorer';
import type { ScreenshotCard } from '../screenshots/useScreenshotExplorer';
import { isUnauthorized } from './isUnauthorized';
import { VISUAL_SAVES_PAGE_SIZE } from './saveDocuments';
import { savesTabHref } from './savesTabHref';
import { useVisualAccount } from './useVisualAccount';

export type SavesTab = 'screenshots' | 'flows';
type SavesTabStatus = 'loading' | 'login-required' | 'error' | 'loaded';

export type SavesPageState = {
  tab: SavesTab;
  onTabChange: (tab: SavesTab) => void;
  user: ReturnType<typeof useVisualAccount>;
  totalCounts: Record<SavesTab, number | null>;
} & (
  | { status: 'loading' }
  | { status: 'login-required' }
  | { status: 'error'; retry: () => void; pagination: ExplorerPagination }
  | {
      status: 'loaded';
      tab: SavesTab;
      onTabChange: (tab: SavesTab) => void;
      screenshotCards: ScreenshotCard[];
      flowCards: FlowCard[];
      pagination: ExplorerPagination;
    }
);

type SavedScreenshotNode = NonNullable<
  NonNullable<MyVisualSavedScreenshotsQuery['myVisualSavedScreenshots']['edges'][number]['node']>
>;

type SavedFlowNode = NonNullable<NonNullable<MyVisualSavedFlowsQuery['myVisualSavedFlows']['edges'][number]['node']>>;

function toScreenshotCard(node: SavedScreenshotNode): ScreenshotCard | null {
  const productNode = node.product;
  if (!productNode) {
    return null;
  }
  return {
    id: node.id ?? '',
    imageUrl: node.imageUrl ?? '',
    imageAlt: node.imageAlt ?? '',
    title: node.title ?? null,
    platform: (node.platform ?? null) as VisualPlatform | null,
    screenType: (node.screenType ?? null) as VisualScreenType | null,
    product: {
      id: productNode.id ?? '',
      name: productNode.name ?? '',
      slug: productNode.slug ?? '',
      logoUrl: productNode.logoUrl ?? '',
      summary: productNode.summary ?? '',
    },
  };
}

function toFlowCard(node: SavedFlowNode): FlowCard | null {
  const cover = node.coverScreenshot;
  const productNode = node.product;
  if (!cover || !productNode) {
    return null;
  }
  return {
    id: node.id ?? '',
    title: node.title ?? '',
    description: node.description ?? '',
    platform: resolveVisualPlatform(node.platform),
    flowType: resolveVisualFlowType(node.flowType as VisualFlowType),
    stepCount: node.stepCount ?? 0,
    coverImageUrl: cover.imageUrl ?? '',
    coverImageAlt: cover.imageAlt ?? '',
    product: {
      id: productNode.id ?? '',
      name: productNode.name ?? '',
      slug: productNode.slug ?? '',
      logoUrl: productNode.logoUrl ?? '',
    },
  };
}

function confirmedTotalCount(status: SavesTabStatus, totalCount: number, showCounts: boolean): number | null {
  return showCounts && status === 'loaded' ? totalCount : null;
}

export function isSavesTabValue(value: string | null): value is SavesTab {
  return value === 'screenshots' || value === 'flows';
}

export function readSavesTabParam(searchParams: URLSearchParams): SavesTab {
  const raw = searchParams.get('tab');
  return isSavesTabValue(raw) ? raw : 'screenshots';
}

/**
 * 내 저장 페이지 상태. 로그인 필수 — 미인증 시 login-required.
 * 탭별 화면/플로 카드를 저장 시각 내림차순으로 한 페이지씩 보여 준다. 현재 탭의 페이지는 URL의
 * after·trail(pageTrail)이 정하므로 상세에 다녀오거나 새로고침해도 같은 페이지로 돌아온다.
 */
export function useSavesPage(initialTab: SavesTab = 'screenshots'): SavesPageState {
  const apolloClient = useApolloClient();
  const user = useVisualAccount(accountId => {
    // Another account loads its own lists below; the same one keeps its ID, so only the refused lists are read again.
    if (accountId !== account) return;
    for (const target of ['screenshots', 'flows'] as const) {
      if (statuses[target] === 'login-required') void loadPage(target, loadedAfter.current[target] ?? null);
    }
  });
  const account = user == null ? user : user.id;
  const generations = useRef<Record<SavesTab, number>>({
    screenshots: 0,
    flows: 0,
  });
  // The cursor each tab's cards were read with; a different URL cursor means another page must load.
  const loadedAfter = useRef<Record<SavesTab, string | null | undefined>>({
    screenshots: undefined,
    flows: undefined,
  });
  const cursorAccount = useRef<string | undefined>(undefined);
  const discardedAfter = useRef<string | null>(null);
  const [dataAccount, setDataAccount] = useState<string | null | undefined>(undefined);
  const searchParams = useSearchParams();
  const navigate = useNavigate();
  const tab = isSavesTabValue(searchParams.get('tab')) ? readSavesTabParam(searchParams) : initialTab;
  const after = searchParams.get('after');
  const [statuses, setStatuses] = useState<Record<SavesTab, SavesTabStatus>>({
    screenshots: 'loading',
    flows: 'loading',
  });
  const status =
    account === undefined
      ? 'loading'
      : account === null
        ? 'login-required'
        : account !== dataAccount
          ? 'loading'
          : statuses[tab];
  const [screenshotCards, setScreenshotCards] = useState<ScreenshotCard[]>([]);
  const [flowCards, setFlowCards] = useState<FlowCard[]>([]);
  const [screenshotTotalCount, setScreenshotTotalCount] = useState(0);
  const [flowTotalCount, setFlowTotalCount] = useState(0);
  const [screenshotCursor, setScreenshotCursor] = useState<string | null>(null);
  const [flowCursor, setFlowCursor] = useState<string | null>(null);
  const [screenshotHasNext, setScreenshotHasNext] = useState(false);
  const [flowHasNext, setFlowHasNext] = useState(false);
  if (account !== dataAccount) {
    setDataAccount(account);
    setScreenshotCards([]);
    setFlowCards([]);
    setScreenshotTotalCount(0);
    setFlowTotalCount(0);
    setScreenshotCursor(null);
    setFlowCursor(null);
    setScreenshotHasNext(false);
    setFlowHasNext(false);
    setStatuses({ screenshots: 'loading', flows: 'loading' });
  }

  const loadPage = useCallback(
    async (target: SavesTab, pageAfter: string | null) => {
      const requestGeneration = ++generations.current[target];
      loadedAfter.current[target] = pageAfter;
      setStatuses(previous => ({ ...previous, [target]: 'loading' }));
      const variables = pageAfter
        ? { first: VISUAL_SAVES_PAGE_SIZE, after: pageAfter }
        : { first: VISUAL_SAVES_PAGE_SIZE, page: 0 };
      try {
        if (target === 'screenshots') {
          const result = await apolloClient.query({
            query: MyVisualSavedScreenshotsDocument,
            variables,
            fetchPolicy: 'no-cache',
            context: { queryDeduplication: false },
          });
          if (generations.current[target] !== requestGeneration) return;
          const connection = result.data?.myVisualSavedScreenshots;
          setScreenshotCards(
            (connection?.edges ?? []).flatMap(edge => {
              const card = edge.node ? toScreenshotCard(edge.node) : null;
              return card ? [card] : [];
            })
          );
          setScreenshotTotalCount(connection?.totalCount ?? 0);
          setScreenshotCursor(connection?.pageInfo?.endCursor ?? null);
          setScreenshotHasNext(connection?.pageInfo?.hasNextPage ?? false);
        } else {
          const result = await apolloClient.query({
            query: MyVisualSavedFlowsDocument,
            variables,
            fetchPolicy: 'no-cache',
            context: { queryDeduplication: false },
          });
          if (generations.current[target] !== requestGeneration) return;
          const connection = result.data?.myVisualSavedFlows;
          setFlowCards(
            (connection?.edges ?? []).flatMap(edge => {
              const card = edge.node ? toFlowCard(edge.node) : null;
              return card ? [card] : [];
            })
          );
          setFlowTotalCount(connection?.totalCount ?? 0);
          setFlowCursor(connection?.pageInfo?.endCursor ?? null);
          setFlowHasNext(connection?.pageInfo?.hasNextPage ?? false);
        }
        setStatuses(previous => ({ ...previous, [target]: 'loaded' }));
      } catch (error) {
        if (generations.current[target] !== requestGeneration) return;
        if (!isUnauthorized(error)) console.error('Failed to load visual saves', error);
        setStatuses(previous => ({
          ...previous,
          [target]: isUnauthorized(error) ? 'login-required' : 'error',
        }));
      }
    },
    [apolloClient]
  );

  const pageAfter = useRef(after);
  pageAfter.current = after;
  const pageTab = useRef(tab);
  pageTab.current = tab;
  useEffect(() => {
    if (!account) return;
    // Save cursors belong to one account, so the page in the URL is kept only for the account that opened it.
    if (cursorAccount.current !== undefined && cursorAccount.current !== account) {
      discardedAfter.current = pageAfter.current;
    }
    cursorAccount.current = account;
    const isDiscarded = pageAfter.current !== null && pageAfter.current === discardedAfter.current;
    const currentAfter = isDiscarded ? null : pageAfter.current;
    if (isDiscarded) {
      navigate(savesTabHref(pageTab.current), {
        replace: true,
        preventScrollReset: true,
      });
    }
    const accountGenerations = generations.current;
    void loadPage('screenshots', pageTab.current === 'screenshots' ? currentAfter : null);
    void loadPage('flows', pageTab.current === 'flows' ? currentAfter : null);
    return () => {
      accountGenerations.screenshots += 1;
      accountGenerations.flows += 1;
    };
  }, [account, loadPage, navigate]);

  useEffect(() => {
    // Once the URL has left the discarded cursor, its owner can come back and open that page again.
    if (after !== discardedAfter.current) discardedAfter.current = null;
    if (!account || loadedAfter.current[tab] === undefined || loadedAfter.current[tab] === after) return;
    // The previous account's cursor is being replaced by the first page; reading it would fail.
    if (after !== null && after === discardedAfter.current) return;
    void loadPage(tab, after);
  }, [account, loadPage, tab, after]);

  const retry = useCallback(() => {
    void loadPage(tab, after);
  }, [loadPage, tab, after]);

  const onTabChange = useCallback(
    (next: SavesTab) => {
      navigate(savesTabHref(next), { preventScrollReset: true });
    },
    [navigate]
  );

  const cursor = tab === 'screenshots' ? screenshotCursor : flowCursor;
  const hasNext = tab === 'screenshots' ? screenshotHasNext : flowHasNext;
  const pagination: ExplorerPagination = {
    ...buildPageNavigation('/saves', searchParams, hasNext ? cursor : null),
    firstHref: firstPageHref('/saves', searchParams),
  };

  const showCounts = account != null && account === dataAccount && status !== 'login-required';
  const pageState = {
    tab,
    onTabChange,
    user,
    totalCounts: {
      screenshots: confirmedTotalCount(statuses.screenshots, screenshotTotalCount, showCounts),
      flows: confirmedTotalCount(statuses.flows, flowTotalCount, showCounts),
    },
  };
  if (status === 'loading' || status === 'login-required') {
    return { ...pageState, status };
  }
  if (status === 'error') {
    return { ...pageState, status, retry, pagination };
  }
  return {
    ...pageState,
    status: 'loaded',
    screenshotCards,
    flowCards,
    pagination,
  };
}
