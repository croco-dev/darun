'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { ProductBySlugOnHasMigrationInfoDocument } from '@darun/provider-graphql';
import { useLocale } from 'next-intl';

gql`
  query ProductBySlugOnHasMigrationInfo($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
      id
      migrationAlternatives {
        migration {
          checkedOn
        }
      }
    }
  }
`;

/** Reads apart from the recommended alternatives, so a failure there does not hide the data-transfer entry. */
export function useHasMigrationInfo(slug: string): boolean {
  const { data, error } = useQuery(ProductBySlugOnHasMigrationInfoDocument, {
    variables: { slug, locale: useLocale() },
    fetchPolicy: 'no-cache',
    ssr: false,
  });
  // A failed read keeps the entry, because the view behind it explains the failure and offers a retry.
  return Boolean(error) || Boolean(data?.productBySlug?.migrationAlternatives.some(({ migration }) => migration));
}
