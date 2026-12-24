import { gql } from '@apollo/client';
import { getClient } from '@darun/utils-apollo-client/server';

const productBasicQuery = gql`
  query ProductBasicOnAdminDetailPage($slug: String!) {
    tempProductBySlug(slug: $slug) {
      id
      name
      slug
      summary
      logoUrl
    }
  }
`;

/** `null` means no service has this address; `undefined` means the lookup failed. */
export async function getProductBasic(slug: string) {
  try {
    const { data } = await getClient().query<{
      tempProductBySlug?: {
        id: string;
        name: string;
        slug: string;
        summary?: string | null;
        logoUrl?: string | null;
      } | null;
    }>({
      query: productBasicQuery,
      variables: { slug },
    });
    return data?.tempProductBySlug;
  } catch (error) {
    console.error(`Failed to load product basics for "${slug}"`, error);
    return undefined;
  }
}

/** Sub-pages name the target service so an upload never lands on the wrong product unnoticed. */
export async function getProductSubpage(slug: string, action: string) {
  const name = (await getProductBasic(slug))?.name.trim();
  return {
    title: action,
    description: name ? `${name} · ${slug}` : slug,
    documentTitle: `${action}${name ? ` · ${name}` : ''} | 다른 관리자`,
  };
}
