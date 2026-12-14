import { gql } from '@apollo/client';

gql`
  query VisualWritingDictionary($intent: VisualWritingIntent!, $after: String) {
    visualWritingExamples(intent: $intent, after: $after) {
      nodes {
        id
        excerpt
        productName
        screenshotId
        screenshotTitle
        imageAlt
      }
      next
    }
  }
`;
