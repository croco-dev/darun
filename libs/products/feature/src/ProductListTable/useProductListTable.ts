import { gql } from '@apollo/client';
import { useSuspenseQuery } from '@apollo/client/react';
import {
  AllProductsOnProductListTableDocument,
  PausedProductsOnProductListTableDocument,
} from '@darun/provider-graphql';
import { useEffect, useRef, useState } from 'react';

gql`
  query AllProductsOnProductListTable($first: Int, $after: String, $last: Int, $before: String) {
    allProducts(first: $first, after: $after, last: $last, before: $before) {
      edges {
        cursor
        node {
          id
          logoUrl
          slug
          name
          summary
        }
      }
      pageInfo {
        endCursor
        hasNextPage
        startCursor
        hasPreviousPage
      }
      totalCount
    }
  }
`;

gql`
  query PausedProductsOnProductListTable($first: Int, $after: String, $last: Int, $before: String) {
    allProducts(first: $first, after: $after, last: $last, before: $before, pausedOnly: true) {
      edges {
        cursor
        node {
          id
          logoUrl
          slug
          name
          summary
        }
      }
      pageInfo {
        endCursor
        hasNextPage
        startCursor
        hasPreviousPage
      }
      totalCount
    }
  }
`;

const defaultViewCount = 50;

export function useProductListTable(pausedOnly = false) {
  const [pageCount, setPageCount] = useState(1);
  const [isNavigating, setIsNavigating] = useState(false);
  const { data, error, refetch } = useSuspenseQuery(
    pausedOnly ? PausedProductsOnProductListTableDocument : AllProductsOnProductListTableDocument,
    pausedOnly
      ? { variables: { first: defaultViewCount }, fetchPolicy: 'network-only', errorPolicy: 'all' }
      : {
          variables: { first: defaultViewCount },
        }
  );

  // Refs to prevent stale closure in callbacks
  const endCursorRef = useRef(data?.allProducts?.pageInfo?.endCursor);
  const startCursorRef = useRef(data?.allProducts?.pageInfo?.startCursor);

  useEffect(() => {
    endCursorRef.current = data?.allProducts?.pageInfo?.endCursor;
    startCursorRef.current = data?.allProducts?.pageInfo?.startCursor;
  }, [data]);

  const loadFirstPage = () => {
    setIsNavigating(true);
    setPageCount(1);
    void refetch({ first: defaultViewCount, after: undefined, last: undefined, before: undefined })
      .catch(() => {})
      .finally(() => setIsNavigating(false));
  };

  const loadNextPage = () => {
    if (!data?.allProducts?.pageInfo?.hasNextPage || !endCursorRef.current) {
      return;
    }
    setIsNavigating(true);
    setPageCount(prev => prev + defaultViewCount);
    refetch({
      first: defaultViewCount,
      after: endCursorRef.current,
      last: undefined,
      before: undefined,
    })
      .catch(() => {
        setPageCount(prev => Math.max(1, prev - defaultViewCount));
      })
      .finally(() => {
        setIsNavigating(false);
      });
  };

  const loadPreviousPage = () => {
    if (!data?.allProducts?.pageInfo?.hasPreviousPage || !startCursorRef.current) {
      return;
    }
    setIsNavigating(true);
    setPageCount(prev => Math.max(1, prev - defaultViewCount));
    refetch({
      first: undefined,
      after: undefined,
      last: defaultViewCount,
      before: startCursorRef.current,
    })
      .catch(() => {
        setPageCount(prev => prev + defaultViewCount);
      })
      .finally(() => {
        setIsNavigating(false);
      });
  };

  return {
    error,
    products: data?.allProducts?.edges ?? [],
    totalCount: data?.allProducts?.totalCount,
    hasNextPage: data?.allProducts?.pageInfo?.hasNextPage,
    hasPreviousPage: data?.allProducts?.pageInfo?.hasPreviousPage,
    pageCount,
    isNavigating,
    loadFirstPage,
    loadNextPage,
    loadPreviousPage,
  };
}
