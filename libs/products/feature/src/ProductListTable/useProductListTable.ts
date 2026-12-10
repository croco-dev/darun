import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { AdminProductsOnProductListTableDocument } from '@darun/provider-graphql';
import { ADMIN_LIST_PAGE_SIZE, useAdminListParams } from '@darun/ui-admin';

gql`
  query AdminProductsOnProductListTable(
    $first: Int
    $after: String
    $query: String
    $status: AdminProductStatus
    $sort: AdminListSort
  ) {
    adminProducts(first: $first, after: $after, query: $query, status: $status, sort: $sort) {
      edges {
        node {
          id
          logoUrl
          slug
          name
          summary
          publishedAt
          updatedAt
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

export const productStatusFilters = ['ALL', 'DRAFT', 'PUBLISHED', 'PAUSED'] as const;
export const productSorts = ['NEWEST', 'RECENTLY_UPDATED'] as const;

export function useProductListTable() {
  const list = useAdminListParams({ filters: productStatusFilters, sorts: productSorts });
  const status = list.filter === 'ALL' ? undefined : list.filter;
  const { data, previousData, loading, error, refetch } = useQuery(AdminProductsOnProductListTableDocument, {
    variables: {
      first: ADMIN_LIST_PAGE_SIZE,
      after: list.after,
      query: list.query || undefined,
      status,
      sort: list.sort,
    },
    fetchPolicy: 'cache-and-network',
  });
  const page = (data ?? previousData)?.adminProducts;

  return {
    list,
    products: page?.edges.map(edge => edge.node) ?? [],
    totalCount: page?.totalCount ?? 0,
    endCursor: page?.pageInfo.endCursor,
    hasNextPage: page?.pageInfo.hasNextPage ?? false,
    loading: loading && !page,
    refreshing: loading && !!page,
    error: loading ? undefined : error,
    retry: () => void refetch().catch(() => {}),
  };
}
