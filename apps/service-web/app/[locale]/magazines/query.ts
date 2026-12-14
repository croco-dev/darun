import { graphql } from '../../../../../libs/__generated__/gql';

export const publishedMagazinesQuery = graphql(`
  query PublishedMagazinesForMagazineIndex($first: Int!, $after: String) {
    publishedMagazines(first: $first, after: $after) {
      edges {
        node {
          id
          slug
          title
          summary
          backgroundImageUrl
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`);

export const publishedMagazinesByAuthorQuery = graphql(`
  query PublishedMagazinesByAuthor($author: ID!, $first: Int!, $after: String) {
    publishedMagazines(authorId: $author, first: $first, after: $after) {
      edges {
        node {
          id
          slug
          title
          summary
          backgroundImageUrl
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`);
