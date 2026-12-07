import { gql, type ApolloClient } from '@apollo/client';
import { ComparableProductAlternativesDocument } from '@darun/provider-graphql';

gql`
  query ComparableProductAlternatives($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
      comparableAlternativeIds
      alternativeDetails(manualOnly: true) {
        product {
          id
          name
          slug
        }
      }
    }
  }
`;

export async function readComparisonAlternatives(client: ApolloClient, slug: string, locale: string) {
  try {
    const { data } = await client.query({
      query: ComparableProductAlternativesDocument,
      variables: { slug, locale },
      fetchPolicy: 'no-cache',
      context: { timeout: 3000 },
    });
    const source = data?.productBySlug;
    if (!source) return [];

    const comparableIds = new Set(source.comparableAlternativeIds);
    return source.alternativeDetails.map(entry => entry.product).filter(product => comparableIds.has(product.id));
  } catch {
    // The deployed API can lag behind the web. Keep the main comparison usable.
    return null;
  }
}
