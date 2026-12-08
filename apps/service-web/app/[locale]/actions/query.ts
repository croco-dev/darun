import { graphql } from '../../../../../libs/__generated__/gql';

export const productActionLinks = graphql(`
  query ProductActionLinksOnDiscovery($role: ProductLinkRole!, $first: Int!, $locale: String!, $after: ID) {
    productActionLinks(role: $role, first: $first, locale: $locale, after: $after) {
      links {
        id
        productName
        title
        url
      }
      nextAfter
    }
  }
`);
