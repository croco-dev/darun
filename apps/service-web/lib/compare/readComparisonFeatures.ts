import { gql, type ApolloClient } from '@apollo/client';
import type { FeatureComparison } from './featureRows';

const comparisonFeatures = gql`
  query ProductFeaturesForComparison($slug1: String!, $slug2: String!, $locale: String!) {
    first: productBySlug(slug: $slug1, locale: $locale) {
      featureComparison {
        criterionId
        label
        definition
        features {
          id
          name
          summary
        }
      }
    }
    second: productBySlug(slug: $slug2, locale: $locale) {
      featureComparison {
        criterionId
        label
        definition
        features {
          id
          name
          summary
        }
      }
    }
  }
`;

type ComparisonProduct = { featureComparison: FeatureComparison[] | null } | null;
type FeaturePair = readonly [FeatureComparison[] | null, FeatureComparison[] | null];

export async function readComparisonFeatures(
  client: ApolloClient,
  slug1: string,
  slug2: string,
  locale: string
): Promise<FeaturePair> {
  try {
    // Optional feature data gets its own deadline so an API rollout or a slow read cannot hide the base comparison.
    const { data } = await client.query<{ first: ComparisonProduct; second: ComparisonProduct }>({
      query: comparisonFeatures,
      variables: { slug1, slug2, locale },
      fetchPolicy: 'no-cache',
      context: { timeout: 3000 },
    });
    return [data?.first?.featureComparison ?? null, data?.second?.featureComparison ?? null];
  } catch {
    return [null, null];
  }
}
