import { gql } from '@apollo/client';
import { getClient } from '@darun/utils-apollo-client/server';

const productBasicQuery = gql`
  query ProductBasicOnAdminDetailPage($slug: String!) {
    tempProductBySlug(slug: $slug) {
      id
      name
      slug
    }
  }
`;

export async function getProductBasic(slug: string) {
  try {
    const { data } = await getClient({ static: true }).query<{
      tempProductBySlug?: { id: string; name: string; slug: string } | null;
    }>({
      query: productBasicQuery,
      variables: { slug },
    });
    return data?.tempProductBySlug ?? null;
  } catch (error) {
    console.error(`Failed to load product basics for "${slug}"`, error);
    return null;
  }
}

/** Sub-pages name the target service so an upload never lands on the wrong product unnoticed. */
export async function getProductSubpage(slug: string, action: string) {
  const product = await getProductBasic(slug);
  return {
    title: action,
    description: product ? `${product.name} · ${product.slug}` : slug,
    documentTitle: `${action}${product?.name ? ` · ${product.name}` : ''} | 다른 관리자`,
  };
}
