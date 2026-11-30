import { gql, NetworkStatus } from '@apollo/client';
import { useBackgroundQuery, useReadQuery, type QueryRef } from '@apollo/client/react';
import { AnalyticsEvents, track } from '@darun/analytics-client';
import {
  SearchProductsOnSearchProductListDocument,
  SearchProductsOnSearchProductListQuery,
} from '@darun/provider-graphql';
import { useLocale } from 'next-intl';
import { useEffect, useId, useRef } from 'react';

gql`
  query SearchProductsOnSearchProductList($query: String!, $locale: String!) {
    searchProducts(query: $query, locale: $locale) {
      id
      slug
      name
      logoUrl
      summary
      tags {
        id
        name
      }
    }
  }
`;

type SearchResultRef = QueryRef<SearchProductsOnSearchProductListQuery>;

export type SearchProduct = NonNullable<SearchProductsOnSearchProductListQuery['searchProducts']>[number];

export function useSearchProductListQuery(query: string, locale: string): SearchResultRef {
  const requestId = useId();
  const [result] = useBackgroundQuery(SearchProductsOnSearchProductListDocument, {
    fetchPolicy: 'network-only',
    queryKey: requestId,
    context: { queryDeduplication: false },
    variables: { query, locale },
  });
  return result;
}

export function useSearchProductList({ query, result }: { query: string; result: SearchResultRef }) {
  const locale = useLocale();
  const { data, dataState, error, networkStatus } = useReadQuery(result);
  const lastTrackedSearch = useRef<{
    query: string;
    locale: string;
  } | null>(null);

  useEffect(() => {
    const searchQuery = query.trim();
    if (!searchQuery || error || dataState !== 'complete' || networkStatus !== NetworkStatus.ready) return;
    const previous = lastTrackedSearch.current;
    if (previous?.query === query && previous.locale === locale) return;
    lastTrackedSearch.current = { query, locale };
    track(AnalyticsEvents.SEARCH_PERFORMED, {
      query: searchQuery,
      resultCount: data.searchProducts.length,
    });
  }, [query, locale, data, dataState, error, networkStatus]);

  return { products: data?.searchProducts ?? [], query: query.trim() };
}
