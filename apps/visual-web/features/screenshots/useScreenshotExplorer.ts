'use client';

import {
  VisualScreenshotsOnExplorerDocument,
  type VisualScreenshotsOnExplorerQuery,
  type VisualUiElement,
  type VisualCapturePeriod,
  type VisualScreenshotsOnExplorerQueryVariables,
} from '@darun/provider-graphql';
import type { VisualPlatform, VisualScreenType } from '@darun/provider-graphql';
import {
  readExplorerProductParam,
  readExplorerQueryParam,
  useExplorerQuery,
  type ExplorerBaseState,
  type ExplorerFilters,
  type ExplorerSearchDraft,
} from '../explorer/useExplorerQuery';
import { isVisualPlatformValue, isVisualScreenTypeValue, isVisualUiElementValue } from '../explorer/visualTaxonomy';
import { VISUAL_SCREENSHOTS_PAGE_SIZE, VISUAL_SCREENSHOTS_WITH_LOOKAHEAD } from './documents';

export type ScreenshotCard = {
  id: string;
  imageUrl: string;
  imageAlt: string;
  title: string | null;
  capturedOn?: string | null;
  platform: VisualPlatform | null;
  screenType: VisualScreenType | null;
  product: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string;
    summary: string;
    screenshotCount?: number;
  };
};

export type ScreenshotExplorerState = ExplorerBaseState<ScreenshotCard> & {
  screenType: string | null;
  capturePeriod: VisualCapturePeriod | null;
  screenLanguage: string | null;
  showScreenshots?: boolean;
  languageInputError?: boolean;
  relaxations: NonNullable<VisualScreenshotsOnExplorerQuery['visualScreenshots']['relaxations']>;
  onCapturePeriodChange: (value: VisualCapturePeriod | null) => void;
  element: VisualUiElement | null;
  onScreenTypeChange: (value: string) => void;
  onElementChange: (value: string) => void;
};

type ScreenshotNode = NonNullable<
  NonNullable<VisualScreenshotsOnExplorerQuery['visualScreenshots']['edges'][number]['node']>
>;

export const CAPTURE_PERIOD_OPTIONS = [
  { value: 'LAST_30_DAYS', label: '최근 30일' },
  { value: 'LAST_YEAR', label: '최근 1년' },
  { value: 'UNKNOWN', label: '촬영일 미상' },
] as const satisfies readonly { value: VisualCapturePeriod; label: string }[];

export function readCapturePeriod(value: string | null): VisualCapturePeriod | null {
  return CAPTURE_PERIOD_OPTIONS.find(option => option.value === value)?.value ?? null;
}

export function readScreenLanguage(value: string | null): string | null {
  return value?.trim().toLowerCase() || null;
}

export function readScreenshotFilters(searchParams: URLSearchParams): ExplorerFilters {
  const platformParam = searchParams.get('platform');
  const screenTypeParam = searchParams.get('screenType');
  const elementParam = searchParams.get('element');
  const capturePeriod = readCapturePeriod(searchParams.get('capturePeriod'));
  const screenLanguage = readScreenLanguage(searchParams.get('screenLanguage'));
  return {
    query: readExplorerQueryParam(searchParams),
    platform: isVisualPlatformValue(platformParam) ? platformParam : null,
    secondary: isVisualScreenTypeValue(screenTypeParam) ? screenTypeParam : null,
    product: readExplorerProductParam(searchParams),
    element: isVisualUiElementValue(elementParam) ? elementParam : null,
    ...(capturePeriod && { capturePeriod }),
    ...(screenLanguage && { screenLanguage }),
    ...(searchParams.get('view') === 'screenshots' && { showScreenshots: true }),
  };
}

export function mapEdgeToCard(node: ScreenshotNode): ScreenshotCard | null {
  const productNode = node.product;
  if (!productNode?.id || !productNode.slug || !node.id || !node.imageUrl) {
    return null;
  }
  return {
    id: node.id ?? '',
    imageUrl: node.imageUrl ?? '',
    imageAlt: node.imageAlt ?? '',
    title: node.title ?? null,
    ...(node.capturedOn !== undefined && { capturedOn: node.capturedOn }),
    platform: node.platform ?? null,
    screenType: node.screenType ?? null,
    product: {
      id: productNode.id ?? '',
      name: productNode.name ?? '',
      slug: productNode.slug ?? '',
      logoUrl: productNode.logoUrl ?? '',
      summary: productNode.summary ?? '',
    },
  };
}

export function screenshotFilterVariables(
  filters: ExplorerFilters
): Omit<VisualScreenshotsOnExplorerQueryVariables, 'first' | 'after'> {
  const element = filters.element ?? null;
  return {
    query: filters.query,
    platform: isVisualPlatformValue(filters.platform) ? filters.platform : null,
    screenType: isVisualScreenTypeValue(filters.secondary) ? filters.secondary : null,
    uiElements: isVisualUiElementValue(element) ? [element] : null,
    productSlug: filters.product,
    ...(filters.capturePeriod && { capturePeriod: filters.capturePeriod }),
    ...(filters.screenLanguage && { screenLanguage: filters.screenLanguage }),
  };
}

const SCREENSHOT_OPTIONS = {
  document: VisualScreenshotsOnExplorerDocument,
  connectionKey: 'visualScreenshots',
  pageSize: VISUAL_SCREENSHOTS_WITH_LOOKAHEAD,
  boundedPagination: true,
  basePath: '/',
  secondaryParamKey: 'screenType',
  clearFiltersTo: '/',
  readFilters: readScreenshotFilters,
  buildVariables: (filters: ExplorerFilters) => ({ ...screenshotFilterVariables(filters), includeRelaxations: true }),
  mapEdgeToCard,
  getEdges: (data: unknown) => readConnection(data)?.edges.slice(0, VISUAL_SCREENSHOTS_PAGE_SIZE),
  getConnection: (data: unknown) => {
    const connection = readConnection(data);
    if (!connection) return undefined;
    const edges = connection.edges.slice(0, VISUAL_SCREENSHOTS_PAGE_SIZE);
    return {
      totalCount: connection.totalCount,
      pageInfo: { hasNextPage: connection.edges.length > edges.length, endCursor: edges.at(-1)?.cursor },
    };
  },
  getNodeId: (node: ScreenshotNode) => node.id,
  refetchLabel: 'Failed to refetch screenshots',
  loadMoreLabel: 'Failed to load more screenshots',
} as const;

function readConnection(data: unknown) {
  return (data as VisualScreenshotsOnExplorerQuery | undefined)?.visualScreenshots;
}

export function readScreenshotLookahead(edges: NonNullable<ReturnType<typeof readConnection>>['edges']) {
  const node = edges[VISUAL_SCREENSHOTS_PAGE_SIZE]?.node;
  return node ? (mapEdgeToCard(node)?.id ?? null) : null;
}

export function useScreenshotExplorer(
  searchDraft?: ExplorerSearchDraft
): ScreenshotExplorerState & { nextId: string | null } {
  const state = useExplorerQuery(SCREENSHOT_OPTIONS, searchDraft);
  const connection = readConnection(state.data);
  const languageInputError = Boolean(state.screenLanguage && state.invalidArgs);
  return {
    ...state,
    languageInputError,
    networkError: state.networkError && !languageInputError,
    nextId: connection ? readScreenshotLookahead(connection.edges) : null,
    screenType: state.secondary,
    capturePeriod: state.capturePeriod ?? null,
    screenLanguage: state.screenLanguage ?? null,
    relaxations: !state.loading && !state.error && connection?.totalCount === 0 ? (connection.relaxations ?? []) : [],
    element: (state.element ?? null) as VisualUiElement | null,
    onScreenTypeChange: state.onSecondaryChange,
    onElementChange: state.onElementChange ?? (() => {}),
  };
}
