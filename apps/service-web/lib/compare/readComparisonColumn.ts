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
    }
  }
`;

type RegisteredFeature = { id: string; name: string; summary: string | null };

type ComparisonColumnData = {
  productBySlug: {
    links: { id: string; link: string; role: string | null }[];
    features: RegisteredFeature[];
  } | null;
};

export type ComparisonColumn = {
  officialUrl: string | null;
  features: RegisteredFeature[];
};

// The official link and registered features of one compared service. Switch candidates are read separately so a slow
// candidate lookup never takes these with it.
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
    if (!source) return { officialUrl: null, features: [] };

    // Only a link marked as the official site gets that label; a primary docs or download link does not.
    return {
      officialUrl: source.links.find(link => link.role === 'official')?.link ?? null,
      features: source.features,
    };
  } catch {
    // The deployed API can lag behind the web. Keep the main comparison usable.
    return null;
  }
}
