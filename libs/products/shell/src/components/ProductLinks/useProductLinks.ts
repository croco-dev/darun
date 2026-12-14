import { gql } from '@apollo/client';
import { useBackgroundQuery, useReadQuery } from '@apollo/client/react';
import { ProductOnProductLinksDocument } from '@darun/provider-graphql';
import { useLocale } from 'next-intl';
import { productSectionQueryOptions } from '../ProductSectionContent';

gql`
  query ProductOnProductLinks($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
      id
      links {
        id
        displayLink
        link
        title
        iconUrl
        role
        isPrimary
      }
    }
  }
`;

export type ProductLinksRef = ReturnType<typeof useProductLinksQuery>['queryRef'];

// One request feeds every place the links appear, so retrying from the error notice updates all of them.
export function useProductLinksQuery(slug: string) {
  const locale = useLocale();
  const [queryRef, { refetch }] = useBackgroundQuery(ProductOnProductLinksDocument, {
    ...productSectionQueryOptions,
    variables: { slug, locale },
  });
  return { queryRef, refetch };
}

export function useProductLinks(queryRef: ProductLinksRef) {
  const { data, error } = useReadQuery(queryRef);
  return { links: data?.productBySlug?.links ?? [], error };
}
