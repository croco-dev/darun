import { graphql } from '../../../../../libs/__generated__/gql';

export const recentProductsForArchive = graphql(`
  query RecentProductsForArchive($first: Int!, $locale: String!, $after: String) {
    recentProductsPage(first: $first, locale: $locale, after: $after) {
      products {
        id
        name
        slug
        logoUrl
        summary
        publishedAt
        tags {
          id
          name
        }
      }
      nextCursor
    }
  }
`);

export const RECENT_ARCHIVE_PAGE_SIZE = 16;
