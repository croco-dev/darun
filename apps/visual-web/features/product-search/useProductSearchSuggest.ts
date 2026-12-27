'use client';

import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useLazyQuery } from '@apollo/client/react';
import { VisualAppsOnCatalogDocument, VisualAppSuggestionsOnAppExplorerDocument } from '@darun/provider-graphql';
import { useSearchSuggestions } from '@darun/ui';
import { useCallback } from 'react';

const MAX_RESULTS = 8;

export type ProductSuggestion = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string;
};

export function useProductSearchSuggest() {
  const client = useApolloClient();
  const [searchVisualApps] = useLazyQuery(VisualAppSuggestionsOnAppExplorerDocument, { fetchPolicy: 'no-cache' });

  const searchCatalogApps = useCallback(
    async (query: string) => {
      const variables = { query, first: MAX_RESULTS };
      const context = { queryDeduplication: false };
      try {
        return (await searchVisualApps({ variables, context })).data?.visualAppSuggestions;
      } catch (error) {
        // The Visual build can reach the previous API while the Lambda deploy is still running.
        if (
          !CombinedGraphQLErrors.is(error) ||
          error.errors.length !== 1 ||
          error.errors[0].extensions?.code !== 'GRAPHQL_VALIDATION_FAILED' ||
          !error.errors[0].message.startsWith('Cannot query field "visualAppSuggestions" on type "Query".')
        ) {
          throw error;
        }
        const { data } = await client.query({
          query: VisualAppsOnCatalogDocument,
          variables,
          fetchPolicy: 'no-cache',
          context,
        });
        return data?.visualApps.edges.map(edge => edge.node);
      }
    },
    [client, searchVisualApps]
  );

  const searchSuggestions = useCallback(
    async (query: string): Promise<ProductSuggestion[]> =>
      ((await searchCatalogApps(query)) ?? []).map(product => ({
        id: product.id ?? '',
        name: product.name ?? '',
        slug: product.slug ?? '',
        logoUrl: product.logoUrl ?? '',
      })),
    [searchCatalogApps]
  );

  return useSearchSuggestions(searchSuggestions);
}
