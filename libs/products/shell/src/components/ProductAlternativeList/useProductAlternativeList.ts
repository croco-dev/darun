import { gql } from '@apollo/client';
import { useApolloClient, useQuery, useSuspenseQuery } from '@apollo/client/react';
import {
  ComparableProductAlternativeIdsDocument,
  ProductWithFeaturesOnProductAlternativeListDocument,
} from '@darun/provider-graphql';
import { useLocale } from 'next-intl';
import { useEffect } from 'react';
import { serializeAlternativeDetails } from '../../utils/alternativeSnapshot';

gql`
  query ProductWithFeaturesOnProductAlternativeList($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
      id
      alternativeDetails {
        reason
        difference
        product {
          id
          slug
          name
          logoUrl
          summary
          tags {
            id
            name
          }
          features {
            emoji
            id
            name
            summary
          }
        }
      }
    }
  }
`;

type ProductAlternativeListProps = {
  slug: string;
  alternativeSnapshot?: string;
};

export const useProductAlternativeList = ({ slug, alternativeSnapshot }: ProductAlternativeListProps) => {
  const locale = useLocale();
  const client = useApolloClient();
  const variables = { slug, locale };
  const cachedAlternatives = alternativeSnapshot
    ? client.readQuery({ query: ProductWithFeaturesOnProductAlternativeListDocument, variables })?.productBySlug
        ?.alternativeDetails
    : undefined;
  const reuse = cachedAlternatives && serializeAlternativeDetails(cachedAlternatives) === alternativeSnapshot;
  const { data, error, refetch } = useSuspenseQuery(ProductWithFeaturesOnProductAlternativeListDocument, {
    errorPolicy: 'all',
    variables,
    queryKey: alternativeSnapshot,
    fetchPolicy: reuse ? 'cache-first' : 'no-cache',
  });
  useEffect(() => {
    if (!reuse && alternativeSnapshot && !error && data?.productBySlug) {
      client.writeQuery({
        query: ProductWithFeaturesOnProductAlternativeListDocument,
        variables: { slug, locale },
        data,
      });
    }
  }, [client, slug, locale, reuse, alternativeSnapshot, data, error]);
  const alternatives = error ? undefined : data?.productBySlug?.alternativeDetails;
  // Only alternatives sharing a comparison criterion with this product get a compare link.
  const comparable = useQuery(ComparableProductAlternativeIdsDocument, {
    variables,
    skip: !alternatives?.length,
    fetchPolicy: 'no-cache',
    context: { timeout: 3000 },
  });
  return {
    slug,
    alternatives,
    locale,
    failure: error ? { error, refetch } : undefined,
    comparableIds: comparable.data?.productBySlug?.comparableAlternativeIds,
    comparisonUnavailable: Boolean(comparable.error),
  };
};
