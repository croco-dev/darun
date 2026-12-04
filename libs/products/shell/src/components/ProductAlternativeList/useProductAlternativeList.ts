import { gql } from '@apollo/client';
import { useApolloClient, useSuspenseQuery } from '@apollo/client/react';
import { ProductWithFeaturesOnProductAlternativeListDocument } from '@darun/provider-graphql';
import { useLocale } from 'next-intl';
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
  const changed = cachedAlternatives && serializeAlternativeDetails(cachedAlternatives) !== alternativeSnapshot;
  const { data } = useSuspenseQuery(ProductWithFeaturesOnProductAlternativeListDocument, {
    variables,
    queryKey: alternativeSnapshot,
    fetchPolicy: !alternativeSnapshot || changed ? 'network-only' : 'cache-first',
  });
  return {
    slug,
    alternatives: data?.productBySlug?.alternativeDetails,
    locale,
  };
};
