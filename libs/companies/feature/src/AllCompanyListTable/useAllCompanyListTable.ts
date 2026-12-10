'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { AdminCompaniesOnAllCompanyListTableDocument } from '@darun/provider-graphql';
import { ADMIN_LIST_PAGE_SIZE, useAdminListParams } from '@darun/ui-admin';

gql`
  query AdminCompaniesOnAllCompanyListTable($first: Int, $after: String, $query: String) {
    adminCompanies(first: $first, after: $after, query: $query) {
      edges {
        node {
          id
          name
          type
          address
          startAt
        }
      }
      pageInfo {
        endCursor
        hasNextPage
      }
      totalCount
    }
  }
`;

export function useAllCompanyListTable() {
  const list = useAdminListParams();
  const { data, previousData, loading, error, refetch } = useQuery(AdminCompaniesOnAllCompanyListTableDocument, {
    variables: { first: ADMIN_LIST_PAGE_SIZE, after: list.after, query: list.query || undefined },
    fetchPolicy: 'cache-and-network',
  });
  const page = (data ?? previousData)?.adminCompanies;

  return {
    list,
    companies: page?.edges.map(edge => edge.node) ?? [],
    totalCount: page?.totalCount ?? 0,
    endCursor: page?.pageInfo.endCursor,
    hasNextPage: page?.pageInfo.hasNextPage ?? false,
    loading: loading && !page,
    refreshing: loading && !!page,
    error: loading ? undefined : error,
    retry: () => void refetch().catch(() => {}),
  };
}
