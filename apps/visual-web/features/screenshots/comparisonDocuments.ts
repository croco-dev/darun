import { gql } from '@apollo/client';

gql`
  query VisualScreenshotComparisonIndex($after: ID) {
    visualScreenshotComparisonIndex(after: $after) {
      nodes {
        id
        title
        items {
          screenshotId
          label
          imageUrl
          imageAlt
        }
      }
      next
    }
  }
`;

gql`
  query VisualScreenshotComparisonDetail($id: ID!) {
    visualScreenshotComparison(id: $id) {
      id
      title
      purpose
      items {
        screenshotId
        label
        imageUrl
        imageAlt
      }
    }
  }
`;
