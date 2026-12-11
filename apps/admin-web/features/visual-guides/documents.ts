import { gql } from '@apollo/client';

gql`
  query AdminVisualGuideIndex($first: Int, $after: String, $query: String, $published: Boolean, $sort: AdminListSort) {
    adminVisualGuideSummaries(first: $first, after: $after, query: $query, published: $published, sort: $sort) {
      edges {
        node {
          slug
          title
          published
          updatedAt
        }
      }
      pageInfo {
        endCursor
        hasNextPage
      }
      totalCount
    }
  }
`;

gql`
  fragment VisualGuideEditorScreenshot on AdminVisualGuideScreenshot {
    id
    imageRevision
    title
    imageUrl
    imageAlt
    productName
  }
`;

gql`
  query AdminVisualGuideEditor($slug: String!) {
    adminVisualGuide(slug: $slug) {
      slug
      title
      introduction
      revision
      published
      items {
        screenshotId
        imageRevision
        reason
        screenshot {
          ...VisualGuideEditorScreenshot
        }
      }
    }
  }
`;

gql`
  query VisualGuideScreenshotPicker($query: String!, $after: String) {
    adminVisualGuideScreenshots(query: $query, after: $after) {
      nodes {
        ...VisualGuideEditorScreenshot
      }
      next
    }
  }
`;

gql`
  mutation SaveVisualGuideEditor($draft: VisualGuideDraftInput!, $publish: Boolean!) {
    saveVisualGuide(draft: $draft, publish: $publish)
  }
`;

gql`
  mutation UnpublishVisualGuideEditor($slug: String!, $expectedRevision: Int!) {
    unpublishVisualGuide(slug: $slug, expectedRevision: $expectedRevision)
  }
`;
