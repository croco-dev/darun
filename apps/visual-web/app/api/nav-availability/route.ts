import { gql } from '@apollo/client';
import { VisualNavAvailabilityDocument } from '@darun/provider-graphql';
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
  const writingIntents = [data.deleteConfirmation, data.permissionRationale, data.retryAfterFailure];
  if (writingIntents.every(intent => intent?.nodes.length === 0)) emptyTabs.push('/writing-examples');
  return { emptyTabs };
}

export const GET = windowCachedRoute('visual-nav-availability', loadEmptyVisualTabs);
