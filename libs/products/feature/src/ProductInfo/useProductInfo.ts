import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { TempProductBySlugOnProductInfoDocument } from '@darun/provider-graphql';

gql`
  query TempProductBySlugOnProductInfo($slug: String!) {
    tempProductBySlug(slug: $slug) {
      id
      name
      slug
      summary
      logoUrl
      previousNames
    }
  }
`;

type ProductInfoProps = {
  slug: string;
};

export function useProductInfo({ slug }: ProductInfoProps) {
  const { data, loading, error, refetch } = useQuery(TempProductBySlugOnProductInfoDocument, {
    variables: {
      slug,
    },
  });
  return {
    name: data?.tempProductBySlug?.name ?? '',
    slug: data?.tempProductBySlug?.slug,
    summary: data?.tempProductBySlug?.summary,
    logoUrl: data?.tempProductBySlug?.logoUrl,
    loading,
    error,
    refetch,
  };
}
