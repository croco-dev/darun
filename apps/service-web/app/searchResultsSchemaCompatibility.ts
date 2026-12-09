import { gql, Observable } from '@apollo/client';
import { CombinedGraphQLErrors, ServerError } from '@apollo/client/errors';
import { ErrorLink } from '@apollo/client/link/error';
import { LegacyProductsOnSearchProductListDocument } from '@darun/provider-graphql';

gql`
  query LegacyProductsOnSearchProductList($query: String!, $locale: String!) {
    searchProducts(query: $query, locale: $locale) {
      __typename
      id
      slug
      name
      logoUrl
      summary
      tags {
        __typename
        id
        name
      }
      coverScreenshot {
        __typename
        id
        imageUrl
        imageAlt
      }
    }
  }
`;

function isMissingSearchResults(error: unknown): boolean {
  let errors: unknown;
  if (CombinedGraphQLErrors.is(error)) errors = error.errors;
  else if (ServerError.is(error) && error.statusCode === 400) {
    try {
      errors = JSON.parse(error.bodyText).errors;
    } catch {
      return false;
    }
  }
  return (
    Array.isArray(errors) &&
    errors.length === 1 &&
    errors[0]?.extensions?.code === 'GRAPHQL_VALIDATION_FAILED' &&
    typeof errors[0]?.message === 'string' &&
    /^Cannot query field "productSearchResults" on type "Query"\.(?: Did you mean .+\?)?$/.test(errors[0].message)
  );
}

// The service web and GraphQL API deploy independently.
export const searchResultsSchemaCompatibility = new ErrorLink(({ operation, error, forward }) => {
  if (operation.operationType !== 'query' || operation.operationName !== 'SearchProductsOnSearchProductList') return;
  if (!isMissingSearchResults(error)) return;

  const retry = {
    ...operation,
    client: operation.client,
    getContext: operation.getContext,
    setContext: operation.setContext,
    operationName: 'LegacyProductsOnSearchProductList',
    query: LegacyProductsOnSearchProductListDocument,
  };
  return new Observable(observer => {
    const subscription = forward(retry).subscribe({
      next: result => {
        const products = result.data?.['searchProducts'];
        if (!Array.isArray(products)) {
          observer.next(result);
          return;
        }
        observer.next({
          ...result,
          data: {
            productSearchResults: products.map((product: unknown) => ({
              __typename: 'ProductSearchResult',
              product,
              match: null,
            })),
          },
        });
      },
      error: failure => observer.error(failure),
      complete: () => observer.complete(),
    });
    return () => subscription.unsubscribe();
  });
});
