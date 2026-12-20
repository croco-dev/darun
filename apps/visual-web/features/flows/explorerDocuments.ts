import { gql } from '@apollo/client';

export const VISUAL_FLOWS_PAGE_SIZE = 24;

gql`
  query VisualFlowsOnExplorer(
    $query: String
    $platform: VisualPlatform
    $flowType: VisualFlowType
    $productSlug: String
    $first: Int!
    $after: String
  ) {
    visualFlows(
      query: $query
      platform: $platform
      flowType: $flowType
      productSlug: $productSlug
      first: $first
      after: $after
    ) {
      ...FlowExplorerResults
    }
  }

  query VisualTransitionsOnExplorer(
    $query: String
    $platform: VisualPlatform
    $flowType: VisualFlowType
    $productSlug: String
    $first: Int!
    $after: String
    $fromScreenType: VisualScreenType!
    $toScreenType: VisualScreenType!
  ) {
    visualFlows(
      query: $query
      platform: $platform
      flowType: $flowType
      productSlug: $productSlug
      first: $first
      after: $after
      fromScreenType: $fromScreenType
      toScreenType: $toScreenType
    ) {
      ...FlowExplorerResults
    }
  }

  fragment FlowExplorerResults on VisualFlowConnection {
    totalCount
    edges {
      cursor
      node {
        id
        title
        description
        platform
        flowType
        stepCount
        matchedStep
        coverScreenshot {
          id
          imageUrl
          imageAlt
        }
        product {
          id
          name
          slug
          logoUrl
        }
      }
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
`;
