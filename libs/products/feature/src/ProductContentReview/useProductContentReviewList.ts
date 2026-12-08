import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { AdminProductContentReviewInboxDocument, type AdminProductContentReviewFilter } from '@darun/provider-graphql';
import { useReplaceSearchParams, useSearchParams } from '@darun/utils-router';

gql`
  query AdminProductContentReviewInbox($filter: AdminProductContentReviewFilter!, $after: String) {
    adminProductContentReviewPage(filter: $filter, after: $after) {
      items {
        id
        name
        slug
        status
        due
        nextReviewOn
      }
      nextCursor
    }
  }
`;

const reviewFilters: readonly AdminProductContentReviewFilter[] = ['ALL', 'UNREVIEWED', 'CHANGED', 'DUE'];

export function useProductContentReviewList() {
  const params = useSearchParams();
  const replaceParams = useReplaceSearchParams();
  const requested = params.get('filter');
  const filter = reviewFilters.find(value => value === requested) ?? 'ALL';
  // Each visited page's cursor stays in the URL so "previous" and a return from a detail page keep the position.
  const cursors = params.getAll('after');
  const { data, loading, error, refetch } = useQuery(AdminProductContentReviewInboxDocument, {
    variables: { filter, after: cursors[cursors.length - 1] ?? null },
    fetchPolicy: 'no-cache',
  });
  const page = data?.adminProductContentReviewPage;
  const setCursors = (next: string[]) =>
    replaceParams(search => {
      search.delete('after');
      for (const cursor of next) search.append('after', cursor);
    });

  return {
    filter,
    page,
    loading,
    error,
    pageNumber: cursors.length + 1,
    selectFilter: (value: AdminProductContentReviewFilter) =>
      replaceParams(search => {
        if (value === 'ALL') search.delete('filter');
        else search.set('filter', value);
        search.delete('after');
      }),
    retry: () => void refetch().catch(() => {}),
    previous: () => setCursors(cursors.slice(0, -1)),
    next: () => {
      if (page?.nextCursor) setCursors([...cursors, page.nextCursor]);
    },
  };
}
