import { gql } from '@apollo/client';

gql`
  query VisualScreenshotOnDetail($id: String!) {
    visualScreenshot(id: $id) {
      id
      imageUrl
      imageAlt
      visibleText
      title
      platform
      screenType
      capturedOn
      appVersion
      screenLocale
      product {
        id
        name
        slug
        summary
        logoUrl
      }
    }
  }
`;

gql`
  query VisualSiblingScreenshotsOnDetail(
    $id: String!
    $productSlug: String!
    $first: Int!
    $flowAfter: String
    $includeSiblings: Boolean! = true
  ) {
    visualScreenshot(id: $id) {
      id
      flows(after: $flowAfter) {
        pageInfo {
          hasNextPage
          endCursor
        }
        edges {
          node {
            id
            title
            stepCount
            coverScreenshot {
              id
              imageUrl
              imageAlt
            }
          }
        }
      }
    }
    visualScreenshots(first: $first, productSlug: $productSlug) @include(if: $includeSiblings) {
      totalCount
      edges {
        node {
          id
          imageUrl
          imageAlt
          title
        }
      }
    }
  }
`;

gql`
  query VisualScreenshotPatternExamples($screenshotId: String!) {
    visualScreenshotPatternExamples(screenshotId: $screenshotId) {
      platform
      screenType
      screenshots {
        id
        imageUrl
        imageAlt
        title
        product {
          name
        }
      }
    }
  }
`;

export const VISUAL_SCREENSHOT_DETAIL_RELATED_SIZE = 8;
export const VISUAL_SCREENSHOT_DETAIL_RELATED_FETCH_SIZE = 9;

gql`
  mutation TrackVisualScreenshotView($id: String!) {
    trackVisualScreenshotView(id: $id) {
      tracked
    }
  }
`;
