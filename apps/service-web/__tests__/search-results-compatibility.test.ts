import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/client';
import { SearchProductsOnSearchProductListDocument } from '@darun/provider-graphql';
import { expect, it, vi } from 'vitest';
import { searchResultsSchemaCompatibility } from '../app/searchResultsSchemaCompatibility';

const variables = { query: 'paper', locale: 'en' };
const product = {
  __typename: 'Product',
  id: 'paper-id',
  slug: 'paper',
  name: 'Paper',
  logoUrl: null,
  summary: 'Documents',
  tags: [],
  coverScreenshot: {
    __typename: 'Screenshot',
    id: 'cover',
    imageUrl: '/images/cover.png',
    imageAlt: 'Editor',
  },
};

function clientFor(fetch: typeof globalThis.fetch) {
  return new ApolloClient({
    cache: new InMemoryCache(),
    link: searchResultsSchemaCompatibility.concat(new HttpLink({ uri: 'http://127.0.0.1/graphql', fetch })),
  });
}

it.each(['application/json', 'application/graphql-response+json'])(
  'keeps results and their cover when the older API replies over %s',
  async contentType => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
      if (typeof init?.body !== 'string') throw new Error('Expected a GraphQL request body');
      const request = JSON.parse(init.body);
      expect(request.variables).toEqual(variables);
      if (request.operationName === 'SearchProductsOnSearchProductList') {
        return new Response(
          JSON.stringify({
            errors: [
              {
                message: 'Cannot query field "productSearchResults" on type "Query". Did you mean "productsCount"?',
                extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
              },
            ],
          }),
          { status: 400, headers: { 'Content-Type': contentType } }
        );
      }
      expect(request.operationName).toBe('LegacyProductsOnSearchProductList');
      expect(request.query).toContain('searchProducts(');
      return Response.json({ data: { searchProducts: [product] } });
    });
    const client = clientFor(fetch);
    try {
      const result = await client.query({ query: SearchProductsOnSearchProductListDocument, variables });
      expect(result.data?.productSearchResults).toEqual([{ __typename: 'ProductSearchResult', product, match: null }]);
      expect(fetch).toHaveBeenCalledTimes(2);
    } finally {
      client.stop();
    }
  }
);

it('leaves a real search failure on the normal error path', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({
      errors: [{ message: 'Search unavailable', extensions: { code: 'INTERNAL_SERVER_ERROR' } }],
    })
  );
  const client = clientFor(fetch);
  try {
    await expect(client.query({ query: SearchProductsOnSearchProductListDocument, variables })).rejects.toThrow(
      'Search unavailable'
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    client.stop();
  }
});
