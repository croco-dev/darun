import { gql } from '@apollo/client';
import { useSuspenseQuery } from '@apollo/client/react';
import { ProductBySlugOnAlternativeProductListDocument } from '@darun/provider-graphql';
import { useLocale } from 'next-intl';

gql`
  query ProductBySlugOnAlternativeProductList($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
      id
      features {
        id
      }
      alternativeDetails {
        reason
        difference
        product {
          id
          name
          slug
          summary
          logoUrl
          features {
            id
          }
        }
      }
    }
  }
`;

type AlternativeProductListProps = {
  slug: string;
};

export function useAlternativeProductList({ slug }: AlternativeProductListProps) {
  const locale = useLocale();
  const { data } = useSuspenseQuery(ProductBySlugOnAlternativeProductListDocument, {
    fetchPolicy: 'network-only',
    variables: { slug, locale },
  });

  return {
    slug,
    alternatives: data?.productBySlug?.alternativeDetails ?? [],
    base: data?.productBySlug,
    locale,
  };
}
