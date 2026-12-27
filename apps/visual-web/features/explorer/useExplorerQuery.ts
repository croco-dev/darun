'use client';

import type { DocumentNode } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient } from '@apollo/client/react';
import type { VisualCapturePeriod } from '@darun/provider-graphql';
import type { SearchSuggestionsStatus } from '@darun/ui';
import { useNavigate, useSearchParams } from '@darun/utils-router';
import { useEffect, useMemo, useState } from 'react';
import { useProductSearchSuggest } from '../product-search/useProductSearchSuggest';
import type { ProductSuggestion } from '../product-search/useProductSearchSuggest';
import { buildPageNavigation, firstPageHref, type PageNavigation } from './pageTrail';

export type ExplorerPagination = PageNavigation & { firstHref: string };

export const VISUAL_QUERY_MAX_LENGTH = 100;

export type ExplorerFilters = {
  query: string | null;
  platform: string | null;
  secondary: string | null;
  product: string | null;
  element?: string | null;
  capturePeriod?: VisualCapturePeriod | null;
  screenLanguage?: string | null;
  fromScreenType?: string | null;
  toScreenType?: string | null;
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
  searchInput: string;
  platform: string | null;
  secondary: string | null;
  element?: string | null;
  product: string | null;
  query: string | null;
  onSearchInputChange: (value: string) => void;
  onSearchSubmit: (event: React.FormEvent) => void;
  onPlatformChange: (value: string) => void;
  onSecondaryChange: (value: string) => void;
  onElementChange?: (value: string) => void;
  onClearFilters: () => void;
  onProductClear: () => void;
  retry: () => void;
  suggestions: readonly ProductSuggestion[];
  suggestionStatus: SearchSuggestionsStatus;
  onSuggestionSelect: (product: ProductSuggestion) => void;
  onSuggestClose: () => void;
  onSearchInputFocus: () => void;
  pagination: ExplorerPagination;
};

type BuildUrlNext = {
  q?: string | null;
  platform?: string | null;
  secondary?: string | null;
  product?: string | null;
  element?: string | null;
  capturePeriod?: VisualCapturePeriod | null;
  screenLanguage?: string | null;
  fromScreenType?: string | null;
  toScreenType?: string | null;
};

type ExplorerQueryOptions<TNode, TCard> = {
  document: DocumentNode;
  transitionDocument?: DocumentNode;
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
  const {
    q = filters.query,
    platform = filters.platform,
    secondary = filters.secondary,
    product = filters.product,
    element = filters.element,
    capturePeriod = filters.capturePeriod,
    screenLanguage = filters.screenLanguage,
  } = next;
  const params = new URLSearchParams();
  const entries = [
    ['q', q],
    ['platform', platform],
    [secondaryParamKey, secondary],
    ['product', product],
    [elementParamKey, element],
    ['capturePeriod', capturePeriod || null],
    ['screenLanguage', screenLanguage || null],
    ['fromScreenType', next.fromScreenType === undefined ? filters.fromScreenType : next.fromScreenType],
    ['toScreenType', next.toScreenType === undefined ? filters.toScreenType : next.toScreenType],
  ] as const;
  for (const [key, value] of entries) {
    if (value != null) params.set(key, value);
  }
  const queryString = params.toString();
  return queryString.length > 0 ? `${basePath}?${queryString}` : basePath;
}

export function useExplorerQuery<TNode, TCard>(
  options: ExplorerQueryOptions<TNode, TCard>,
  searchDraft?: ExplorerSearchDraft
) {
  const searchParams = useSearchParams();
  const navigate = useNavigate();
  const apolloClient = useApolloClient();

  const { suggestions, status: suggestionStatus, clearSuggestions, suggest } = useProductSearchSuggest();

  const filters = useMemo(() => options.readFilters(searchParams), [options, searchParams]);
  const { query, platform, secondary, product, capturePeriod, screenLanguage, fromScreenType, toScreenType } = filters;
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
  const after = searchParams.get('after');

  const observable = useMemo(
    () =>
      queryLengthError
        ? null
        : apolloClient.watchQuery({
            query:
              fromScreenType && toScreenType && options.transitionDocument
                ? options.transitionDocument
                : options.document,
            variables: {
              ...options.buildVariables({
                query,
                platform,
                secondary,
                product,
                element,
                capturePeriod,
                screenLanguage,
                fromScreenType,
                toScreenType,
              }),
              first: options.pageSize,
              after,
            },
            notifyOnNetworkStatusChange: true,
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
      fromScreenType,
      toScreenType,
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

  const navigateTo = (next: BuildUrlNext) => {
    clearSuggestions();
    navigate(buildUrl({ q: searchInput.trim().length > 0 ? searchInput : null, ...next }));
  };

  const handleSearchInputChange = (value: string) => {
    setSearchInput(value);
    if (product === null) {
      suggest(value);
    }
  };

  const onSearchSubmit: ExplorerBaseState<TCard>['onSearchSubmit'] = event => {
    event.preventDefault();
    navigateTo({});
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
    queryLengthError: showQueryLengthError,
    networkError,
    cards,
    totalCount: connection?.totalCount ?? 0,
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
    onScreenLanguageChange: (value: string | null) => navigateTo({ screenLanguage: value }),
    fromScreenType,
    toScreenType,
    onFromScreenTypeChange: (value: string) => navigateTo({ fromScreenType: value || null }),
    onToScreenTypeChange: (value: string) => navigateTo({ toScreenType: value || null }),
    onElementChange: (value: string) => navigateTo({ element: value.length > 0 ? value : null }),
    onClearFilters,
    onProductClear: () => navigateTo({ product: null }),
    retry,
    pagination: {
      ...buildPageNavigation(options.basePath, searchParams, hasNextPage ? endCursor : null),
      firstHref: firstPageHref(options.basePath, searchParams),
    },
    suggestions,
    suggestionStatus,
    onSuggestionSelect,
    onSuggestClose: clearSuggestions,
    onSearchInputFocus,
  };
}
