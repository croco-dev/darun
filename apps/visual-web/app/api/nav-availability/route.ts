import { gql } from '@apollo/client';
import { VisualNavAvailabilityDocument, type VisualWritingIntent } from '@darun/provider-graphql';
import { windowCachedRoute } from '../../../features/layout/windowCachedRoute';
import { container } from '../../serverContainer';

gql`
  query VisualNavAvailability {
    visualFlows(first: 1) {
      totalCount
    }
    visualScreenshotComparisonIndex {
      nodes {
        id
      }
    }
    visualGuides {
      nodes {
        slug
      }
    }
    deleteConfirmation: visualWritingExamples(intent: DELETE_CONFIRMATION) {
      nodes {
        id
      }
    }
    permissionRationale: visualWritingExamples(intent: PERMISSION_RATIONALE) {
      nodes {
        id
      }
    }
    retryAfterFailure: visualWritingExamples(intent: RETRY_AFTER_FAILURE) {
      nodes {
        id
      }
    }
  }
`;

async function loadEmptyVisualTabs(): Promise<{ emptyTabs: string[] }> {
  const { data } = await container.serverApolloClient.query({
    query: VisualNavAvailabilityDocument,
    fetchPolicy: 'no-cache',
    context: { fetchOptions: { cache: 'no-store' } },
  });
  if (!data) throw new Error('Visual tab availability is missing');
  const emptyTabs: string[] = [];
  if (data.visualFlows?.totalCount === 0) emptyTabs.push('/flows');
  if (data.visualScreenshotComparisonIndex?.nodes.length === 0) emptyTabs.push('/comparisons');
  if (data.visualGuides?.nodes.length === 0) emptyTabs.push('/guides');
  // Keyed by every intent so a new intent fails here until the query reads it too.
  const writingExamplesByIntent: Record<VisualWritingIntent, { nodes: unknown[] } | null | undefined> = {
    DELETE_CONFIRMATION: data.deleteConfirmation,
    PERMISSION_RATIONALE: data.permissionRationale,
    RETRY_AFTER_FAILURE: data.retryAfterFailure,
  };
  if (Object.values(writingExamplesByIntent).every(examples => examples?.nodes.length === 0)) {
    emptyTabs.push('/writing-examples');
  }
  return { emptyTabs };
}

export const GET = windowCachedRoute('visual-nav-availability', loadEmptyVisualTabs);
