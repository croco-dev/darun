import { gql, type ApolloClient } from '@apollo/client';

const comparisonColumn = gql`
  query ProductComparisonColumn($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
      links {
        id
        link
        role
      }
      features {
        id
        name
        summary
      }
      alternativeDetails {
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

type RegisteredFeature = { id: string; name: string; summary: string | null };
type AlternativeProduct = { id: string; name: string; slug: string; logoUrl: string | null; summary: string | null };

type ComparisonColumnData = {
  productBySlug: {
    links: { id: string; link: string; role: string | null }[];
    features: RegisteredFeature[];
    alternativeDetails: { product: AlternativeProduct }[];
  } | null;
};

export type ComparisonColumn = {
  officialUrl: string | null;
  features: RegisteredFeature[];
  alternatives: AlternativeProduct[];
};

// The official link, registered features, and alternatives of one compared service.
export async function readComparisonColumn(
  client: ApolloClient,
  slug: string,
  locale: string
): Promise<ComparisonColumn | null> {
  try {
    const { data } = await client.query<ComparisonColumnData>({
      query: comparisonColumn,
      variables: { slug, locale },
      fetchPolicy: 'no-cache',
      context: { timeout: 3000 },
    });
    const source = data?.productBySlug;
    if (!source) return { officialUrl: null, features: [], alternatives: [] };

    // Only a link marked as the official site gets that label; a primary docs or download link does not.
    return {
      officialUrl: source.links.find(link => link.role === 'official')?.link ?? null,
      features: source.features,
      alternatives: source.alternativeDetails.map(entry => entry.product),
    };
  } catch {
    // The deployed API can lag behind the web. Keep the main comparison usable.
    return null;
  }
}
