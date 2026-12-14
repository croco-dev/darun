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
          logoUrl
          summary
        }
      }
    }
  }
`;

export type ComparisonAlternative = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  summary: string | null;
};

type ComparableProductAlternativesData = {
  productBySlug: {
    comparableAlternativeIds: string[];
    alternativeDetails: { product: ComparisonAlternative }[];
  } | null;
};

// Admin-picked alternatives that share a comparison criterion with the service, so every candidate has rows to compare.
export async function readComparisonAlternatives(
  client: ApolloClient,
  slug: string,
  locale: string
): Promise<ComparisonAlternative[] | null> {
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
