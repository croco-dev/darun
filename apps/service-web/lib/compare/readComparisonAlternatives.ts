import { gql, type ApolloClient } from '@apollo/client';

const comparableProductAlternatives = gql`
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

type ComparableProductAlternativesData = {
  productBySlug: {
    comparableAlternativeIds: string[];
    alternativeDetails: { product: { id: string; name: string; slug: string } }[];
  } | null;
};

export async function readComparisonAlternatives(client: ApolloClient, slug: string, locale: string) {
  try {
    const { data } = await client.query<ComparableProductAlternativesData>({
      query: comparableProductAlternatives,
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
