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
      description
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

type ColumnOriginal = { description: string | null; features: ReadonlyMap<string, OriginalFeature> };

// Only a translated comparison needs the registered Korean text, to pair features and to tell which section of the
// introduction is which, so a failed read leaves the column as is.
async function readOriginal(client: ApolloClient, slug: string): Promise<ColumnOriginal> {
  try {
    const { data } = await client.query<{
      productBySlug: { description?: string | null; features: OriginalFeature[] } | null;
    }>({
      query: comparedFeatureOriginals,
      variables: { slug, locale: 'ko' },
      fetchPolicy: 'no-cache',
      context: { timeout: 3000 },
    });
    const source = data?.productBySlug;
    return {
      description: source?.description ?? null,
      features: new Map(source?.features.map(feature => [feature.id, feature])),
    };
  } catch {
    return { description: null, features: new Map() };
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
    const [{ data }, original] = await Promise.all([
      client.query<ComparisonColumnData>({
        query: comparisonColumn,
        variables: { slug, locale },
        fetchPolicy: 'no-cache',
        context: { timeout: 3000 },
      }),
      locale === 'ko' ? undefined : readOriginal(client, slug),
    ]);
    const source = data?.productBySlug;
    if (!source) return { officialUrl: null, features: [], fit: readDescriptionFit(null) };

    // Only a link marked as the official site gets that label; a primary docs or download link does not.
    return {
      officialUrl: source.links.find(link => link.role === 'official')?.link ?? null,
      features: original
        ? source.features.map(feature => ({ ...feature, original: original.features.get(feature.id) }))
        : source.features,
      fit: readDescriptionFit(source.description, original?.description),
    };
  } catch {
    // The deployed API can lag behind the web. Keep the main comparison usable.
    return null;
  }
}
