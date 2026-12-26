import { gql } from '@apollo/client';
import { MetadataRoute } from 'next';
import { container } from './serverContainer';

// Generate at request time: an API failure must not become a cached empty catalog.
export const revalidate = 0;

const VISUAL_SITEMAP_PAGE_SIZE = 48;

const screenshotsQuery = gql`
  query VisualScreenshotsForSitemap($first: Int!, $after: String) {
    visualScreenshots(first: $first, after: $after) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
        }
      }
    }
  }
`;

const flowsQuery = gql`
  query VisualFlowsForSitemap($first: Int!, $after: String) {
    visualFlows(first: $first, after: $after) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
        }
      }
    }
  }
`;

const appsQuery = gql`
  query VisualAppsForSitemap($first: Int!, $after: String) {
    visualApps(first: $first, after: $after) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          slug
        }
      }
    }
  }
`;

type SitemapNode = { id?: string; slug?: string };
type SitemapConnection = {
  edges: Array<{ node: SitemapNode }>;
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};

async function fetchAll(
  query: typeof screenshotsQuery,
  key: 'visualScreenshots' | 'visualFlows' | 'visualApps',
  field: keyof SitemapNode = 'id'
): Promise<string[]> {
  const client = container.serverApolloClient;
  const values = new Set<string>();
  const cursors = new Set<string>();
  let after: string | undefined;

  for (;;) {
    const { data } = await client.query<Record<string, SitemapConnection | undefined>>({
      query,
      variables: { first: VISUAL_SITEMAP_PAGE_SIZE, after },
      fetchPolicy: 'no-cache',
    });
    const connection = data?.[key];
    if (
      !connection ||
      !Array.isArray(connection.edges) ||
      connection.edges.length > VISUAL_SITEMAP_PAGE_SIZE ||
      typeof connection.pageInfo?.hasNextPage !== 'boolean' ||
      !(connection.pageInfo.endCursor === null || typeof connection.pageInfo.endCursor === 'string')
    ) {
      throw new Error(`Invalid ${key} sitemap response`);
    }

    const previousSize = values.size;
    for (const edge of connection.edges) {
      const value = edge?.node?.[field];
      if (typeof value !== 'string' || !value) {
        throw new Error(`Invalid ${key} sitemap ${field}`);
      }
      values.add(value);
    }
    if (!connection.pageInfo.hasNextPage) return [...values];

    const cursor = connection.pageInfo.endCursor;
    if (!cursor || cursors.has(cursor) || values.size === previousSize) {
      throw new Error(`Non-progressing ${key} sitemap cursor`);
    }
    cursors.add(cursor);
    after = cursor;
  }
}

export function buildVisualSitemapEntries({
  screenshotIds,
  flowIds,
  appSlugs,
}: {
  screenshotIds: string[];
  flowIds: string[];
  appSlugs: string[];
}): MetadataRoute.Sitemap {
  const base = 'https://visual.darun.io';
  const listPaths = [...(flowIds.length > 0 ? ['/flows'] : []), ...(appSlugs.length > 0 ? ['/apps'] : [])];
  const detailPaths = [
    ...screenshotIds.map(id => `/screenshots/${id}`),
    ...flowIds.map(id => `/flows/${id}`),
    ...appSlugs.map(slug => `/apps/${encodeURIComponent(slug)}`),
  ];
  return [
    { url: `${base}/`, changeFrequency: 'daily' as const, priority: 1 },
    ...listPaths.map(path => ({ url: `${base}${path}`, changeFrequency: 'daily' as const, priority: 0.8 })),
    ...detailPaths.map(path => ({ url: `${base}${path}`, changeFrequency: 'weekly' as const, priority: 0.6 })),
  ];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [screenshotIds, flowIds, appSlugs] = await Promise.all([
    fetchAll(screenshotsQuery, 'visualScreenshots'),
    fetchAll(flowsQuery, 'visualFlows'),
    fetchAll(appsQuery, 'visualApps', 'slug'),
  ]);
  return buildVisualSitemapEntries({ screenshotIds, flowIds, appSlugs });
}
