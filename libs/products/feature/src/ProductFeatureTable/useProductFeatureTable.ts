import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { TempProductBySlugOnProductFeatureTableDocument } from '@darun/provider-graphql';
import type { ReactNode } from 'react';

gql`
  query TempProductBySlugOnProductFeatureTable($slug: String!) {
    tempProductBySlug(slug: $slug) {
      id
      features {
        id
        name
        emoji
        summary
      }
    }
  }
`;

type ProductFeatureTableProps = {
  slug: string;
  editFeature: (id: string) => void;
  editScreenshots?: (id: string) => void;
  translationAction?: (id: string) => ReactNode;
};

export function useProductFeatureTable({
  slug,
  editFeature,
  editScreenshots,
  translationAction,
}: ProductFeatureTableProps) {
  const { data, loading, error, refetch } = useQuery(TempProductBySlugOnProductFeatureTableDocument, {
    variables: { slug },
    // Keep mounted row actions while an edit refreshes the table.
    notifyOnNetworkStatusChange: false,
  });
  return {
    features: data?.tempProductBySlug?.features,
    loading,
    error,
    editFeature,
    editScreenshots,
    refetch,
    translationAction,
  };
}
