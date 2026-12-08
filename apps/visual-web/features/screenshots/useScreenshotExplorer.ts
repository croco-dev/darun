'use client';

import {
  VisualScreenshotsOnExplorerDocument,
  type VisualScreenshotsOnExplorerQuery,
  type VisualUiElement,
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
  element: VisualUiElement | null;
  onScreenTypeChange: (value: string) => void;
  onElementChange: (value: string) => void;
};

type ScreenshotNode = NonNullable<
  NonNullable<VisualScreenshotsOnExplorerQuery['visualScreenshots']['edges'][number]['node']>
>;

export function readScreenshotFilters(searchParams: URLSearchParams): ExplorerFilters {
  const platformParam = searchParams.get('platform');
  const screenTypeParam = searchParams.get('screenType');
  const elementParam = searchParams.get('element');
  return {
    query: readExplorerQueryParam(searchParams),
    platform: isVisualPlatformValue(platformParam) ? platformParam : null,
    secondary: isVisualScreenTypeValue(screenTypeParam) ? screenTypeParam : null,
    product: readExplorerProductParam(searchParams),
    element: isVisualUiElementValue(elementParam) ? elementParam : null,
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
  buildVariables: screenshotFilterVariables,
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
  return {
    ...state,
    nextId: connection ? readScreenshotLookahead(connection.edges) : null,
    screenType: state.secondary,
    element: (state.element ?? null) as VisualUiElement | null,
    onScreenTypeChange: state.onSecondaryChange,
    onElementChange: state.onElementChange ?? (() => {}),
  };
}
