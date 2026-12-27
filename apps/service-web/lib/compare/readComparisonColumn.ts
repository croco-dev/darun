import { gql, type ApolloClient } from '@apollo/client';
import { readDescriptionFit, type DescriptionFit } from '@darun/products-shell/description-fit';

const comparisonColumn = gql`
  query ProductComparisonColumn($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
      description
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

const comparedFeatureOriginals = gql`
  query ComparedFeatureOriginals($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
      features {
        id
        name
        summary
      }
    }
  }
`;

type OriginalFeature = { id: string; name: string; summary: string | null };
type RegisteredFeature = OriginalFeature & { original?: OriginalFeature };

type ComparisonColumnData = {
  productBySlug: {
    description?: string | null;
    links: { id: string; link: string; role: string | null }[];
    features: RegisteredFeature[];
  } | null;
};

export type ComparisonColumn = {
  officialUrl: string | null;
  features: RegisteredFeature[];
  fit: DescriptionFit;
};

// Only the pairing of a translated comparison needs the registered Korean text, so a failed read leaves the column as is.
async function readFeatureOriginals(client: ApolloClient, slug: string): Promise<Map<string, OriginalFeature>> {
  try {
    const { data } = await client.query<{ productBySlug: { features: OriginalFeature[] } | null }>({
      query: comparedFeatureOriginals,
      variables: { slug, locale: 'ko' },
      fetchPolicy: 'no-cache',
      context: { timeout: 3000 },
    });
    return new Map(data?.productBySlug?.features.map(feature => [feature.id, feature]));
  } catch {
    return new Map();
  }
}

// The official link, registered features and editorial fit of one compared service. Switch candidates are read separately so a slow
// candidate lookup never takes these with it.
export async function readComparisonColumn(
  client: ApolloClient,
  slug: string,
  locale: string
): Promise<ComparisonColumn | null> {
  try {
    const [{ data }, originals] = await Promise.all([
      client.query<ComparisonColumnData>({
        query: comparisonColumn,
        variables: { slug, locale },
        fetchPolicy: 'no-cache',
        context: { timeout: 3000 },
      }),
      locale === 'ko' ? undefined : readFeatureOriginals(client, slug),
    ]);
    const source = data?.productBySlug;
    if (!source) return { officialUrl: null, features: [], fit: readDescriptionFit(null) };

    // Only a link marked as the official site gets that label; a primary docs or download link does not.
    return {
      officialUrl: source.links.find(link => link.role === 'official')?.link ?? null,
      features: originals
        ? source.features.map(feature => ({ ...feature, original: originals.get(feature.id) }))
        : source.features,
      fit: readDescriptionFit(source.description),
    };
  } catch {
    // The deployed API can lag behind the web. Keep the main comparison usable.
    return null;
  }
}
