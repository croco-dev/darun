import { gql, NetworkStatus } from '@apollo/client';
import { skipToken, useBackgroundQuery, useQuery, useReadQuery, type QueryRef } from '@apollo/client/react';
import { AnalyticsEvents, track } from '@darun/analytics-client';
import {
  SearchDiscontinuationNoticesDocument,
  SearchProductsOnSearchProductListDocument,
  SearchProductsOnSearchProductListQuery,
} from '@darun/provider-graphql';
import { useLocale } from 'next-intl';
import { useEffect, useId, useRef } from 'react';

gql`
  query SearchProductsOnSearchProductList($query: String!, $locale: String!) {
    productSearchResults(query: $query, locale: $locale) {
      match {
        field
        excerpt
      }
      coverScreenshot {
        id
        imageUrl
        imageAlt
      }
      product {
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
  }
`;

gql`
  query SearchDiscontinuationNotices($query: String!) {
    searchProductDiscontinuationNotices(query: $query) {
      slug
      name
    }
  }
`;

export type SearchResultRef = QueryRef<SearchProductsOnSearchProductListQuery>;

type SearchResult = SearchProductsOnSearchProductListQuery['productSearchResults'][number];
export type SearchProduct = SearchResult['product'] & Pick<SearchResult, 'match' | 'coverScreenshot'>;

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

export function useSearchDiscontinuationNotices(query: string) {
  return useQuery(
    SearchDiscontinuationNoticesDocument,
    query ? { variables: { query }, fetchPolicy: 'no-cache', context: { queryDeduplication: false } } : skipToken
  );
}

export function useSearchProductList(query: string, result: SearchResultRef): SearchProduct[] {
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
      resultCount: data.productSearchResults.length,
    });
  }, [query, locale, data, dataState, error, networkStatus]);

  return (
    data?.productSearchResults.map(({ product, match, coverScreenshot }) => ({
      ...product,
      match,
      coverScreenshot,
    })) ?? []
  );
}
