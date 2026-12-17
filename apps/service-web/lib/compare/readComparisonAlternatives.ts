import { gql, type ApolloClient } from '@apollo/client';
import { hasFeaturesToCompare } from '@darun/products-shell';

const comparableProductAlternatives = gql`
  query ComparableProductAlternatives($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
      alternativeDetails(manualOnly: true) {
        product {
          id
          name
          slug
          logoUrl
          summary
          features {
            id
          }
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
  features: { id: string }[] | null;
};

type ComparableProductAlternativesData = {
  productBySlug: {
    alternativeDetails: { product: ComparisonAlternative }[];
  } | null;
};

// Admin-picked alternatives. The page keeps those whose registered features line up with the other column.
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

    return source.alternativeDetails.map(entry => entry.product);
  } catch {
    // The deployed API can lag behind the web. Keep the main comparison usable.
    return null;
  }
}

// A swap pairs a candidate with the column that stays; the comparison lines up registered features by name.
export async function withFeaturesToCompare(
  candidates: Promise<ComparisonAlternative[] | null>,
  kept: Promise<{ features: readonly unknown[] } | null>
): Promise<ComparisonAlternative[] | null> {
  const [list, column] = await Promise.all([candidates, kept]);
  return list?.filter(candidate => hasFeaturesToCompare(column, candidate)) ?? null;
}
