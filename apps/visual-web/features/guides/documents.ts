import { gql } from '@apollo/client';

gql`
  query VisualGuideIndex($after: String) {
    visualGuides(after: $after) {
      nodes {
        slug
        title
        introduction
      }
      next
    }
  }
`;

gql`
  query VisualGuideArticle($slug: String!) {
    visualGuide(slug: $slug) {
      slug
      title
      introduction
      items {
        reason
        screenshot {
          id
          imageUrl
          imageAlt
          title
          productName
        }
      }
    }
  }
`;
