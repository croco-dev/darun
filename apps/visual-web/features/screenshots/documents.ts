import { gql } from '@apollo/client';

gql`
  query VisualScreenshotsOnExplorer(
    $query: String
    $platform: VisualPlatform
    $screenType: VisualScreenType
    $uiElements: [VisualUiElement!]
    $productSlug: String
    $capturePeriod: VisualCapturePeriod
    $screenLanguage: String
    $first: Int!
    $after: String
    $includeRelaxations: Boolean = false
  ) {
    visualScreenshots(
      query: $query
      platform: $platform
      screenType: $screenType
      uiElements: $uiElements
      productSlug: $productSlug
      capturePeriod: $capturePeriod
      screenLanguage: $screenLanguage
      displayableOnly: true
      first: $first
      after: $after
      includeRelaxations: $includeRelaxations
    ) {
      totalCount
      relaxations {
        filter
        totalCount
      }
      edges {
        cursor
        node {
          id
          imageUrl
          imageAlt
          title
          capturedOn
          platform
          screenType
          product {
            id
            name
            slug
            logoUrl
            summary
          }
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
  }
`;

gql`
  query VisualScreenshotsBeforeOnDetail(
    $query: String
    $platform: VisualPlatform
    $screenType: VisualScreenType
    $uiElements: [VisualUiElement!]
    $productSlug: String
    $capturePeriod: VisualCapturePeriod
    $screenLanguage: String
    $first: Int!
    $before: String!
  ) {
    visualScreenshots(
      query: $query
      platform: $platform
      screenType: $screenType
      uiElements: $uiElements
      productSlug: $productSlug
      capturePeriod: $capturePeriod
      screenLanguage: $screenLanguage
      displayableOnly: true
      first: $first
      before: $before
    ) {
      totalCount
      edges {
        cursor
        node {
          id
        }
      }
    }
  }
`;

export const VISUAL_SCREENSHOTS_PAGE_SIZE = 24;
export const VISUAL_SCREENSHOTS_WITH_LOOKAHEAD = VISUAL_SCREENSHOTS_PAGE_SIZE + 1;
