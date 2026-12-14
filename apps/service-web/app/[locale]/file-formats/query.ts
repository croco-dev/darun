import { graphql } from '../../../../../libs/__generated__/gql';

export const productsByFileFormat = graphql(`
  query FileFormatDiscovery($extension: String!, $action: FileFormatAction!, $after: ID) {
    productsByFileFormat(extension: $extension, action: $action, after: $after) {
      formatKnown
      products {
        id
        slug
        name
        sourceUrl
      }
      nextAfter
    }
  }
`);
