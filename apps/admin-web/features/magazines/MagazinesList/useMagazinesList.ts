'use client';

import { gql } from '@apollo/client';
import { skipToken, useQuery } from '@apollo/client/react';
import {
  MagazineTranslationFreshnessOnMagazinesListDocument,
  TempAllMagazinesOnMagazinesListDocument,
} from '@darun/provider-graphql';
import { getMissingGraphQLFields } from '@darun/utils-apollo-client/client';
import { useState } from 'react';

gql`
  query TempAllMagazinesOnMagazinesList($page: Int!) {
    tempAllMagazines(page: $page) {
      totalCount
      totalPages
      magazines {
        id
        slug
        title
        summary
        backgroundImageUrl
        updatedAt
        publishedAt
        author {
          id
          name
        }
      }
    }
  }

  query MagazineTranslationFreshnessOnMagazinesList($entityIds: [String!]!) {
    magazineTranslationFreshness(entityIds: $entityIds) {
      entityId
      field
      status
    }
  }
`;

const batchFields = new Set(['magazineTranslationFreshness']);

export function useMagazinesList() {
  const [page, setPage] = useState(1);
  const { data, loading, error, refetch } = useQuery(TempAllMagazinesOnMagazinesListDocument, {
    variables: { page },
  });

  const magazines = data?.tempAllMagazines?.magazines ?? [];
  const freshness = useQuery(
    MagazineTranslationFreshnessOnMagazinesListDocument,
    !loading && !error && magazines.length
      ? { variables: { entityIds: magazines.map(magazine => magazine.id) }, fetchPolicy: 'no-cache' }
      : skipToken
  );
  const freshnessById = new Map<string, Array<{ field: string; status: string }>>();
  for (const row of freshness.data?.magazineTranslationFreshness ?? []) {
    const rows = freshnessById.get(row.entityId) ?? [];
    rows.push(row);
    freshnessById.set(row.entityId, rows);
  }

  return {
    magazines,
    freshnessById,
    freshnessLoading: freshness.loading,
    freshnessError: Boolean(freshness.error),
    batchFieldMissing: Boolean(getMissingGraphQLFields(freshness.error, 'Query', batchFields)),
    page,
    setPage,
    totalCount: data?.tempAllMagazines?.totalCount ?? 0,
    totalPages: data?.tempAllMagazines?.totalPages ?? 1,
    loading,
    error,
    refetch,
  };
}
