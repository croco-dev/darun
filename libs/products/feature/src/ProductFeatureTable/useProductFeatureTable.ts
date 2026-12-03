import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { TempProductBySlugOnProductFeatureTableDocument } from '@darun/provider-graphql';
import type { ReactNode } from 'react';

gql`
  query TempProductBySlugOnProductFeatureTable($slug: String!) {
    tempProductBySlug(slug: $slug) {
      id
      features: adminFeatures {
        id
        name
        emoji
        summary
        archivedAt
        archiveNote
        revision
      }
    }
  }
`;

export type ProductFeatureArchiveTarget = {
  id: string;
  productId: string;
  name: string;
  revision: number;
  archived: boolean;
};

type ProductFeatureTableProps = {
  slug: string;
  editFeature: (id: string, productId: string) => void;
  editScreenshots?: (id: string) => void;
  translationAction?: (id: string) => ReactNode;
  editComparison?: (feature: Omit<ProductFeatureArchiveTarget, 'archived'>) => void;
  changeArchive?: (feature: ProductFeatureArchiveTarget) => void;
};

export function useProductFeatureTable({
  slug,
  editFeature,
  editScreenshots,
  translationAction,
  editComparison,
  changeArchive,
}: ProductFeatureTableProps) {
  const { data, loading, error, refetch } = useQuery(TempProductBySlugOnProductFeatureTableDocument, {
    variables: { slug },
    // Keep mounted row actions while an edit refreshes the table.
    notifyOnNetworkStatusChange: false,
  });
  return {
    features: data?.tempProductBySlug?.features,
    productId: data?.tempProductBySlug?.id,
    loading,
    error,
    editFeature,
    editScreenshots,
    refetch,
    translationAction,
    editComparison,
    changeArchive,
  };
}
