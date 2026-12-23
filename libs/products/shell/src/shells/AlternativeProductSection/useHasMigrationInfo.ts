'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { MigrationAvailabilityDocument } from '@darun/provider-graphql';
import { useLocale } from 'next-intl';

gql`
  query MigrationAvailability($slug: String!, $locale: String!) {
    productBySlug(slug: $slug, locale: $locale) {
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
  const { data } = useQuery(MigrationAvailabilityDocument, {
    variables: { slug, locale: useLocale() },
    fetchPolicy: 'no-cache',
    ssr: false,
  });
  return Boolean(data?.productBySlug?.migrationAlternatives.some(({ migration }) => migration));
}
