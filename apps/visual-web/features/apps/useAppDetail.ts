'use client';

import { useQuery } from '@apollo/client/react';
import {
  AppCollectionsOnVisualAppsDocument,
  AppDetailOnVisualAppsDocument,
  VisualScreenshotsOnExplorerDocument,
} from '@darun/provider-graphql';
import type { RelatedDetailState } from '../detail/RelatedDetailStatus';
import { VISUAL_SCREENSHOTS_PAGE_SIZE, VISUAL_SCREENSHOTS_WITH_LOOKAHEAD } from '../screenshots/documents';
import { screenshotResultParams, type ResultPage } from '../screenshots/screenshotResultContext';
import {
  mapEdgeToCard,
  readScreenshotFilters,
  readScreenshotLookahead,
  screenshotFilterVariables,
} from '../screenshots/useScreenshotExplorer';
import { VISUAL_APP_DETAIL_COLLECTION_SIZE } from './documents';

export type AppDetailCollectionScreenshot = {
  id: string;
  imageUrl: string;
  imageAlt: string;
  title: string | null;
};

export type AppDetailCollectionFlow = {
  id: string;
  title: string;
  stepCount: number;
  coverImageUrl: string;
  coverImageAlt: string;
};

export type AppDetailData = {
  id: string;
  name: string;
  slug: string;
  summary: string;
  description: string | null;
  logoUrl: string;
  screenshots: AppDetailCollectionScreenshot[];
  screenshotTotalCount: number;
  /** The same first page as the app's screen list, so a screen opened here steps through that list. */
  screenshotResultPage: ResultPage | undefined;
  flows: AppDetailCollectionFlow[];
  flowTotalCount: number;
};

export type InitialAppDetail = NonNullable<
  import('@darun/provider-graphql').AppDetailOnVisualAppsQuery['productBySlug']
>;

export type AppDetailState = RelatedDetailState & {
  status: 'loading' | 'not-found' | 'error' | 'loaded';
  detail: AppDetailData | null;
  screenshotsFailed: boolean;
  flowsFailed: boolean;
  retry: () => void;
};

export function useAppDetail(slug: string, initialDetail?: InitialAppDetail): AppDetailState {
  const initial = initialDetail?.slug === slug ? initialDetail : undefined;
  const primary = useQuery(AppDetailOnVisualAppsDocument, {
    variables: { slug },
    skip: initial !== undefined,
    fetchPolicy: 'no-cache',
  });
  const product = initial ?? primary.data?.productBySlug;
  const related = useQuery(AppCollectionsOnVisualAppsDocument, {
    variables: { productSlug: slug, first: VISUAL_APP_DETAIL_COLLECTION_SIZE },
    skip: !product,
    fetchPolicy: 'no-cache',
    notifyOnNetworkStatusChange: true,
  });
  const screenshotSearch = screenshotResultParams(new URLSearchParams({ product: slug }));
  const screenshotQuery = useQuery(VisualScreenshotsOnExplorerDocument, {
    variables: {
      ...screenshotFilterVariables(readScreenshotFilters(screenshotSearch)),
      first: VISUAL_SCREENSHOTS_WITH_LOOKAHEAD,
    },
    skip: !product,
    fetchPolicy: 'no-cache',
    notifyOnNetworkStatusChange: true,
  });
  const status = product ? 'loaded' : primary.loading ? 'loading' : primary.error ? 'error' : 'not-found';
  const relatedStatus =
    related.loading || screenshotQuery.loading || !product
      ? 'loading'
      : related.error || screenshotQuery.error
        ? 'error'
        : 'loaded';
  const screenshotConnection = screenshotQuery.data?.visualScreenshots;
  const screenshotEdges = screenshotConnection?.edges ?? [];
  const screenshots = screenshotEdges.slice(0, VISUAL_SCREENSHOTS_PAGE_SIZE).flatMap(edge => {
    const card = edge?.node ? mapEdgeToCard(edge.node) : null;
    return card ? [{ id: card.id, imageUrl: card.imageUrl, imageAlt: card.imageAlt, title: card.title }] : [];
  });
  const screenshotResultPage = screenshotConnection && {
    search: screenshotSearch.toString(),
    ids: screenshots.map(screenshot => screenshot.id),
    totalCount: screenshotConnection.totalCount,
    nextId: readScreenshotLookahead(screenshotEdges),
  };
  const flows = (related.data?.visualFlows.edges ?? []).flatMap(edge => {
    const node = edge?.node;
    if (!node?.id || !node.coverScreenshot?.imageUrl) {
      return [];
    }
    return [
      {
        id: node.id,
        title: node.title ?? '',
        stepCount: node.stepCount ?? 0,
        coverImageUrl: node.coverScreenshot.imageUrl,
        coverImageAlt: node.coverScreenshot.imageAlt ?? '',
      },
    ];
  });
  return {
    status,
    detail: product
      ? {
          id: product.id,
          name: product.name,
          slug: product.slug,
          summary: product.summary ?? '',
          description: product.description ?? null,
          logoUrl: product.logoUrl ?? '',
          screenshots,
          screenshotTotalCount: screenshotConnection?.totalCount ?? screenshots.length,
          screenshotResultPage,
          flows,
          flowTotalCount: related.data?.visualFlows.totalCount ?? flows.length,
        }
      : null,
    retry: () => {
      void primary.refetch().catch(() => {});
    },
    relatedStatus,
    screenshotsFailed: screenshotQuery.error !== undefined,
    flowsFailed: related.error !== undefined,
    retryRelated: () => {
      if (related.error) void related.refetch().catch(() => {});
      if (screenshotQuery.error) void screenshotQuery.refetch().catch(() => {});
    },
  };
}
