'use client';

import {
  VisualFlowsOnExplorerDocument,
  VisualTransitionsOnExplorerDocument,
  type FlowExplorerResultsFragment,
  FlowExplorerResultsFragmentDoc,
  useFragment as readFragment,
  type VisualFlowsOnExplorerQuery,
} from '@darun/provider-graphql';
import type { VisualFlowType, VisualPlatform } from '@darun/provider-graphql';
import {
  readExplorerProductParam,
  readExplorerQueryParam,
  useExplorerQuery,
  type ExplorerBaseState,
  type ExplorerFilters,
} from '../explorer/useExplorerQuery';
import {
  isVisualFlowTypeValue,
  isVisualScreenTypeValue,
  isVisualPlatformValue,
  resolveVisualFlowType,
  resolveVisualPlatform,
} from '../explorer/visualTaxonomy';
import { VISUAL_FLOWS_PAGE_SIZE } from './explorerDocuments';

export type FlowCard = {
  id: string;
  title: string;
  description: string;
  platform: VisualPlatform;
  flowType: VisualFlowType;
  stepCount: number;
  matchedStep?: number | null;
  coverImageUrl: string;
  coverImageAlt: string;
  product: { id: string; name: string; slug: string; logoUrl: string };
};

export type FlowExplorerState = ExplorerBaseState<FlowCard> & {
  flowType: string | null;
  fromScreenType?: string | null;
  toScreenType?: string | null;
  onFromScreenTypeChange: (value: string) => void;
  onToScreenTypeChange: (value: string) => void;
  onFlowTypeChange: (value: string) => void;
};

type FlowNode = FlowExplorerResultsFragment['edges'][number]['node'];

function readConnection(data: unknown) {
  return readFragment(FlowExplorerResultsFragmentDoc, (data as VisualFlowsOnExplorerQuery | undefined)?.visualFlows);
}

function readFilterParams(searchParams: URLSearchParams): ExplorerFilters {
  const rawPlatform = searchParams.get('platform');
  const rawFlowType = searchParams.get('flowType');
  const from = searchParams.get('fromScreenType');
  const to = searchParams.get('toScreenType');
  return {
    query: readExplorerQueryParam(searchParams),
    fromScreenType: from && isVisualScreenTypeValue(from) ? from : null,
    toScreenType: to && isVisualScreenTypeValue(to) ? to : null,
    platform: rawPlatform !== null && isVisualPlatformValue(rawPlatform) ? rawPlatform : null,
    secondary: rawFlowType !== null && isVisualFlowTypeValue(rawFlowType) ? rawFlowType : null,
    product: readExplorerProductParam(searchParams),
  };
}

function mapEdgeToCard(node: FlowNode): FlowCard | null {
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
    flowType: resolveVisualFlowType(node.flowType),
    stepCount: node.stepCount ?? 0,
    matchedStep: node.matchedStep,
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

const FLOW_OPTIONS = {
  document: VisualFlowsOnExplorerDocument,
  transitionDocument: VisualTransitionsOnExplorerDocument,
  connectionKey: 'visualFlows',
  pageSize: VISUAL_FLOWS_PAGE_SIZE,
  basePath: '/flows',
  secondaryParamKey: 'flowType',
  clearFiltersTo: '/flows',
  readFilters: readFilterParams,
  buildVariables: (filters: ExplorerFilters) => ({
    query: filters.query,
    platform: filters.platform,
    flowType: filters.secondary,
    productSlug: filters.product,
    ...(filters.fromScreenType &&
      filters.toScreenType && { fromScreenType: filters.fromScreenType, toScreenType: filters.toScreenType }),
  }),
  mapEdgeToCard,
  getEdges: (data: unknown) => readConnection(data)?.edges,
  getConnection: readConnection,
  getNodeId: (node: FlowNode) => node.id,
  refetchLabel: 'Failed to refetch flows',
} as const;

export function useFlowExplorer(): FlowExplorerState {
  const state = useExplorerQuery(FLOW_OPTIONS);
  return {
    ...state,
    flowType: state.secondary,
    onFlowTypeChange: state.onSecondaryChange,
  };
}
