import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { AdminProductContentReviewInboxDocument } from '@darun/provider-graphql';
import { ADMIN_LIST_PAGE_SIZE, useAdminListParams } from '@darun/ui-admin';

gql`
  query AdminProductContentReviewInbox(
    $first: Int
    $after: String
    $filter: AdminProductContentReviewFilter!
    $query: String
  ) {
    adminProductContentReviews(first: $first, after: $after, filter: $filter, query: $query) {
      edges {
        node {
          id
          name
          slug
          status
          due
          nextReviewOn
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

export const reviewFilters = ['ALL', 'UNREVIEWED', 'CHANGED', 'DUE'] as const;

export function useProductContentReviewList() {
  // `filter` keeps links to this list from before the search was added working.
  const list = useAdminListParams({ filters: reviewFilters, filterParam: 'filter' });
  const { data, previousData, loading, error, refetch } = useQuery(AdminProductContentReviewInboxDocument, {
    variables: {
      first: ADMIN_LIST_PAGE_SIZE,
      after: list.after,
      filter: list.filter ?? 'ALL',
      query: list.query || undefined,
    },
    fetchPolicy: 'cache-and-network',
  });
  const page = (data ?? previousData)?.adminProductContentReviews;

  return {
    list,
    items: page?.edges.map(edge => edge.node) ?? [],
    totalCount: page?.totalCount ?? 0,
    endCursor: page?.pageInfo.endCursor,
    hasNextPage: page?.pageInfo.hasNextPage ?? false,
    loading: loading && !page,
    refreshing: loading && !!page,
    error: loading ? undefined : error,
    retry: () => void refetch().catch(() => {}),
  };
}
