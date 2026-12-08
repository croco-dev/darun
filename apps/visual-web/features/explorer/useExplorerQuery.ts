'use client';

import type { DocumentNode, ObservableQuery } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient } from '@apollo/client/react';
import type { VisualCapturePeriod } from '@darun/provider-graphql';
import { useNavigate, useSearchParams } from '@darun/utils-router';
import { useEffect, useMemo, useState } from 'react';
import { useProductSearchSuggest } from '../product-search/useProductSearchSuggest';
import type { ProductSuggestion } from '../product-search/useProductSearchSuggest';

export const VISUAL_QUERY_MAX_LENGTH = 100;

export type ExplorerFilters = {
  query: string | null;
  platform: string | null;
  secondary: string | null;
  product: string | null;
  element?: string | null;
  capturePeriod?: VisualCapturePeriod | null;
  screenLanguage?: string | null;
  showScreenshots?: boolean;
};

export type ExplorerSearchDraft = {
  searchInput: string;
  setSearchInput: (value: string) => void;
};

export type ExplorerBaseState<TCard> = {
  loading: boolean;
  error: Error | undefined;
  queryLengthError: boolean;
  networkError: boolean;
  cards: TCard[];
  totalCount: number;
  hasNextPage: boolean;
  loadingMore: boolean;
  loadMoreError: boolean;
  searchInput: string;
  platform: string | null;
  secondary: string | null;
  element?: string | null;
  product: string | null;
  query: string | null;
  onSearchInputChange: (value: string) => void;
  onSearchSubmit: (event: React.FormEvent, updates?: Pick<BuildUrlNext, 'screenLanguage'>) => void;
  onPlatformChange: (value: string) => void;
  onSecondaryChange: (value: string) => void;
  onElementChange?: (value: string) => void;
  onClearFilters: () => void;
  onProductClear: () => void;
  onLoadMore: () => void;
  retry: () => void;
  suggestions: ProductSuggestion[];
  isSearchingSuggestions: boolean;
  onSuggestionSelect: (product: ProductSuggestion) => void;
  onSuggestClose: () => void;
  onSearchInputFocus: () => void;
  pagination?: { firstHref: string; nextHref: string | null; isFirstPage: boolean };
};

type BuildUrlNext = {
  q?: string | null;
  platform?: string | null;
  secondary?: string | null;
  product?: string | null;
  element?: string | null;
  capturePeriod?: VisualCapturePeriod | null;
  screenLanguage?: string | null;
};

type ExplorerQueryOptions<TNode, TCard> = {
  document: DocumentNode;
  connectionKey: string;
  pageSize: number;
  basePath: string;
  secondaryParamKey: string;
  elementParamKey?: string;
  clearFiltersTo: string | ((product: string | null) => string);
  readFilters: (searchParams: URLSearchParams) => ExplorerFilters;
  buildVariables: (filters: ExplorerFilters) => Record<string, unknown>;
  mapEdgeToCard: (node: TNode) => TCard | null;
  getEdges: (data: unknown) => Array<{ node?: TNode | null } | null> | undefined;
  getConnection: (data: unknown) =>
    | {
        totalCount?: number;
        pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
      }
    | undefined;
  getNodeId: (node: TNode) => string | undefined;
  refetchLabel: string;
  loadMoreLabel: string;
  boundedPagination?: boolean;
};

type EdgeLike<TNode> = { node?: TNode | null } | null;

export function readExplorerQueryParam(searchParams: URLSearchParams) {
  const rawQuery = searchParams.get('q');
  return rawQuery !== null && rawQuery.trim().length > 0 ? rawQuery.trim() : null;
}

export function isOverlongExplorerQuery(query: string | null): boolean {
  return query !== null && query.length > VISUAL_QUERY_MAX_LENGTH;
}

export function readExplorerProductParam(searchParams: URLSearchParams) {
  const rawProduct = searchParams.get('product');
  return rawProduct !== null && rawProduct.trim().length > 0 ? rawProduct.trim() : null;
}

export function buildExplorerUrl(
  basePath: string,
  filters: ExplorerFilters,
  secondaryParamKey: string,
  next: BuildUrlNext,
  elementParamKey = 'element'
) {
  const params = new URLSearchParams();
  const nextQuery = next.q !== undefined ? next.q : filters.query;
  const nextPlatform = next.platform !== undefined ? next.platform : filters.platform;
  const nextSecondary = next.secondary !== undefined ? next.secondary : filters.secondary;
  const nextProduct = next.product !== undefined ? next.product : filters.product;
  const nextElement = next.element !== undefined ? next.element : (filters.element ?? null);
  if (nextQuery !== null) {
    params.set('q', nextQuery);
  }
  if (nextPlatform !== null) {
    params.set('platform', nextPlatform);
  }
  if (nextSecondary !== null) {
    params.set(secondaryParamKey, nextSecondary);
  }
  if (nextProduct !== null) {
    params.set('product', nextProduct);
  }
  if (nextElement !== null) {
    params.set(elementParamKey, nextElement);
  }
  const capturePeriod = next.capturePeriod === undefined ? filters.capturePeriod : next.capturePeriod;
  const screenLanguage = next.screenLanguage === undefined ? filters.screenLanguage : next.screenLanguage;
  if (capturePeriod) params.set('capturePeriod', capturePeriod);
  if (screenLanguage) params.set('screenLanguage', screenLanguage);
  if (filters.showScreenshots) params.set('view', 'screenshots');
  const queryString = params.toString();
  return queryString.length > 0 ? `${basePath}?${queryString}` : basePath;
}

function mergeEdges<TCard>(previousCards: TCard[], incomingCards: TCard[], getId: (card: TCard) => string) {
  const seen = new Set(previousCards.map(card => getId(card)));
  const merged = [...previousCards];
  for (const card of incomingCards) {
    const id = getId(card);
    if (!seen.has(id)) {
      seen.add(id);
      merged.push(card);
    }
  }
  return merged;
}

export { mergeEdges as mergeCardsForTest };

export function useExplorerQuery<TNode, TCard>(
  options: ExplorerQueryOptions<TNode, TCard>,
  searchDraft?: ExplorerSearchDraft
) {
  const searchParams = useSearchParams();
  const navigate = useNavigate();
  const apolloClient = useApolloClient();

  const { suggestions, isSearching: isSearchingSuggestions, clearSuggestions, suggest } = useProductSearchSuggest();

  const filters = useMemo(() => options.readFilters(searchParams), [options, searchParams]);
  const { query, platform, secondary, product, capturePeriod, screenLanguage } = filters;
  const element = filters.element ?? null;
  const elementParamKey = options.elementParamKey ?? 'element';

  const [localSearchInput, setLocalSearchInput] = useState(query ?? '');
  const searchInput = searchDraft?.searchInput ?? localSearchInput;
  const setSearchInput = searchDraft?.setSearchInput ?? setLocalSearchInput;
  const ownsSearchDraft = searchDraft === undefined;
  useEffect(() => {
    if (ownsSearchDraft) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- URL 검색 파라미터 동기화에 필요
      setLocalSearchInput(query ?? '');
    }
  }, [query, ownsSearchDraft]);

  const queryLengthError = isOverlongExplorerQuery(query);
  const after = options.boundedPagination ? searchParams.get('after') : null;

  const observable = useMemo(
    () =>
      queryLengthError
        ? null
        : apolloClient.watchQuery({
            query: options.document,
            variables: {
              ...options.buildVariables({
                query,
                platform,
                secondary,
                product,
                element,
                capturePeriod,
                screenLanguage,
              }),
              first: options.pageSize,
              after,
            },
            notifyOnNetworkStatusChange: true,
            // Keep an earlier fetchMore from writing into a new view of the same filters.
            fetchPolicy: 'no-cache',
            context: { queryDeduplication: false },
          }),
    [
      apolloClient,
      options,
      query,
      platform,
      secondary,
      product,
      element,
      capturePeriod,
      screenLanguage,
      queryLengthError,
      after,
    ]
  );

  const [snapshot, setSnapshot] = useState(() => ({ observable, result: observable?.getCurrentResult() }));
  const result = snapshot.observable === observable ? snapshot.result : observable?.getCurrentResult();
  useEffect(() => {
    if (!observable) return;
    const subscription = observable.subscribe(nextResult => {
      setSnapshot({ observable, result: { ...nextResult } });
    });
    return () => subscription.unsubscribe();
  }, [observable]);

  const [paginationState, setPaginationState] = useState({ observable, loading: false, error: false });
  const loadingMore = paginationState.observable === observable && paginationState.loading;
  const loadMoreError = paginationState.observable === observable && paginationState.error;

  const data = result?.data as unknown;
  const rawEdges = (options.getEdges(data) ?? []) as EdgeLike<TNode>[];
  const cards = rawEdges.flatMap(edge => {
    const node = edge?.node;
    if (!node) {
      return [];
    }
    const card = options.mapEdgeToCard(node);
    return card ? [card] : [];
  });
  const connection = options.getConnection(data);
  const hasNextPage = connection?.pageInfo?.hasNextPage ?? false;
  const endCursor = connection?.pageInfo?.endCursor ?? null;

  const queryError = result?.error;
  const graphQLErrorCodes =
    queryError && CombinedGraphQLErrors.is(queryError) ? queryError.errors.map(error => error.extensions?.code) : [];
  const invalidArgs = graphQLErrorCodes.includes('product/invalid-args');
  const hasQueryLengthError = !screenLanguage && invalidArgs;
  const showQueryLengthError = queryLengthError || hasQueryLengthError;
  const networkError = queryError !== undefined && !hasQueryLengthError;

  const buildUrl = (next: BuildUrlNext) =>
    buildExplorerUrl(options.basePath, filters, options.secondaryParamKey, next, elementParamKey);

  const navigateTo = (next: BuildUrlNext) => navigate(buildUrl(next));

  const onLoadMore = () => {
    if (!observable) return;
    if (options.boundedPagination) {
      if (hasNextPage && endCursor !== null) {
        const params = new URLSearchParams(searchParams);
        params.set('after', endCursor);
        navigate(`${options.basePath}?${params}`);
      }
      return;
    }
    if (loadingMore || !hasNextPage || endCursor === null) {
      return;
    }
    setPaginationState({ observable, loading: true, error: false });
    (observable as ObservableQuery)
      .fetchMore({
        variables: { after: endCursor },
        updateQuery: (previous: unknown, { fetchMoreResult }: { fetchMoreResult: unknown }) => {
          const _previousConnection = options.getConnection(previous);
          const incomingConnection = options.getConnection(fetchMoreResult);
          if (!incomingConnection) {
            return previous as never;
          }
          const previousEdges = (options.getEdges(previous) ?? []) as EdgeLike<TNode>[];
          const incomingEdges = (options.getEdges(fetchMoreResult) ?? []) as EdgeLike<TNode>[];
          const previousIds = new Set(
            previousEdges
              .map(edge => edge?.node && options.getNodeId(edge.node))
              .filter((id): id is string => typeof id === 'string')
          );
          const mergedEdges = [
            ...previousEdges,
            ...incomingEdges.filter(edge => {
              const id = edge?.node ? options.getNodeId(edge.node) : undefined;
              return typeof id === 'string' && !previousIds.has(id);
            }),
          ];
          return {
            ...(previous as Record<string, unknown>),
            [options.connectionKey]: {
              ...(incomingConnection as Record<string, unknown>),
              edges: mergedEdges,
            },
          } as never;
        },
      })
      .catch((e: unknown) => {
        console.error(options.loadMoreLabel, e);
        setPaginationState(current => (current.observable === observable ? { ...current, error: true } : current));
      })
      .finally(() => {
        setPaginationState(current => (current.observable === observable ? { ...current, loading: false } : current));
      });
  };

  const handleSearchInputChange = (value: string) => {
    setSearchInput(value);
    if (product === null) {
      suggest(value);
    }
  };

  const onSearchSubmit: ExplorerBaseState<TCard>['onSearchSubmit'] = (event, updates) => {
    event.preventDefault();
    clearSuggestions();
    navigate(buildUrl({ ...updates, q: searchInput.trim().length > 0 ? searchInput : null }));
  };

  const onSuggestionSelect = (selected: ProductSuggestion) => {
    clearSuggestions();
    setSearchInput('');
    navigate(buildUrl({ q: null, product: selected.slug }));
  };

  const onSearchInputFocus = () => {
    if (product === null && searchInput.trim().length > 0) {
      suggest(searchInput);
    }
  };

  const onPlatformChange = (value: string) => {
    navigateTo({ platform: value.length > 0 ? value : null });
  };

  const onClearFilters = () => {
    setSearchInput('');
    clearSuggestions();
    if (typeof options.clearFiltersTo === 'function') {
      navigate(options.clearFiltersTo(product));
      return;
    }
    navigate(options.clearFiltersTo);
  };

  const retry = () => {
    if (!observable) return;
    observable.refetch().catch((e: unknown) => {
      console.error(options.refetchLabel, e);
    });
  };

  const loading = (result?.loading ?? false) && cards.length === 0;

  return {
    data,
    loading,
    error: queryError,
    invalidArgs,
    showScreenshots: filters.showScreenshots,
    queryLengthError: showQueryLengthError,
    networkError,
    cards,
    totalCount: connection?.totalCount ?? 0,
    hasNextPage,
    loadingMore,
    loadMoreError,
    searchInput,
    platform,
    secondary,
    element,
    capturePeriod,
    screenLanguage,
    product,
    query,
    onSearchInputChange: handleSearchInputChange,
    onSearchSubmit,
    onPlatformChange,
    onSecondaryChange: (value: string) => navigateTo({ secondary: value.length > 0 ? value : null }),
    onCapturePeriodChange: (value: VisualCapturePeriod | null) => navigateTo({ capturePeriod: value }),
    onElementChange: (value: string) => navigateTo({ element: value.length > 0 ? value : null }),
    onClearFilters,
    onProductClear: () => {
      clearSuggestions();
      navigateTo({ product: null });
    },
    onLoadMore,
    retry,
    pagination: options.boundedPagination
      ? {
          firstHref: buildUrl({}),
          nextHref:
            hasNextPage && endCursor !== null
              ? (() => {
                  const params = new URLSearchParams(searchParams);
                  params.set('after', endCursor);
                  return `${options.basePath}?${params}`;
                })()
              : null,
          isFirstPage: after === null,
        }
      : undefined,
    suggestions,
    isSearchingSuggestions,
    onSuggestionSelect,
    onSuggestClose: clearSuggestions,
    onSearchInputFocus,
  };
}
