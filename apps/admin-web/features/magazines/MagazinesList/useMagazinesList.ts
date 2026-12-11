'use client';

import { gql } from '@apollo/client';
import { skipToken, useQuery } from '@apollo/client/react';
import {
  AdminMagazinesOnMagazinesListDocument,
  MagazineTranslationFreshnessOnMagazinesListDocument,
} from '@darun/provider-graphql';
import { ADMIN_LIST_PAGE_SIZE, useAdminListParams } from '@darun/ui-admin';
import { getMissingGraphQLFields } from '@darun/utils-apollo-client/client';

gql`
  query AdminMagazinesOnMagazinesList($first: Int, $after: String, $query: String, $status: AdminMagazineStatus) {
    adminMagazines(first: $first, after: $after, query: $query, status: $status) {
      edges {
        node {
          id
          slug
          title
          summary
          backgroundImageUrl
          updatedAt
          publishedAt
          author {
            id
            name
          }
        }
      }
      pageInfo {
        endCursor
        hasNextPage
      }
      totalCount
    }
  }

  query MagazineTranslationFreshnessOnMagazinesList($entityIds: [String!]!) {
    magazineTranslationFreshness(entityIds: $entityIds) {
      entityId
      field
      status
    }
  }
`;

const batchFields = new Set(['magazineTranslationFreshness']);
export const magazineStatusFilters = ['ALL', 'DRAFT', 'PUBLISHED'] as const;

export function useMagazinesList() {
  const list = useAdminListParams({ filters: magazineStatusFilters });
  const status = list.filter === 'ALL' ? undefined : list.filter;
  const { data, previousData, loading, error, refetch } = useQuery(AdminMagazinesOnMagazinesListDocument, {
    variables: { first: ADMIN_LIST_PAGE_SIZE, after: list.after, query: list.query || undefined, status },
    fetchPolicy: 'cache-and-network',
  });
  const page = (data ?? previousData)?.adminMagazines;
  const magazines = page?.edges.map(edge => edge.node) ?? [];

  const freshness = useQuery(
    MagazineTranslationFreshnessOnMagazinesListDocument,
    data && magazines.length
      ? { variables: { entityIds: magazines.map(magazine => magazine.id) }, fetchPolicy: 'no-cache' }
      : skipToken
  );
  const freshnessById = new Map<string, Array<{ field: string; status: string }>>();
  for (const row of freshness.data?.magazineTranslationFreshness ?? []) {
    const rows = freshnessById.get(row.entityId) ?? [];
    rows.push(row);
    freshnessById.set(row.entityId, rows);
  }

  return {
    list,
    magazines,
    totalCount: page?.totalCount ?? 0,
    endCursor: page?.pageInfo.endCursor,
    hasNextPage: page?.pageInfo.hasNextPage ?? false,
    loading: loading && !page,
    refreshing: loading && !!page,
    error: loading ? undefined : error,
    retry: () => void refetch().catch(() => {}),
    freshnessById,
    freshnessLoading: freshness.loading,
    freshnessError: Boolean(freshness.error),
    batchFieldMissing: Boolean(getMissingGraphQLFields(freshness.error, 'Query', batchFields)),
  };
}
