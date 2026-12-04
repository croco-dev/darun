import { Observable } from '@apollo/client';
import { ErrorLink } from '@apollo/client/link/error';
import { getMissingGraphQLFields } from '@darun/utils-apollo-client/client';
import { withoutGraphQLFields } from './withoutGraphQLFields';

type ResearchJob = {
  result?: { promptVersion?: string; features?: { anchors: object[] }[] } | null;
};

export class ResearchProductScopeUnavailableError extends Error {
  constructor() {
    super('새 조사 근거를 불러올 수 없습니다. 다시 시도해 주세요.');
    this.name = 'ResearchProductScopeUnavailableError';
  }
}

function withLegacyProductScope(job: ResearchJob | null | undefined) {
  const result = job?.result;
  if (!result?.features) return job;
  return {
    ...job,
    result: {
      ...result,
      features: result.features.map(feature => ({
        ...feature,
        anchors: feature.anchors.map(anchor => ({ ...anchor, productScope: null })),
      })),
    },
  };
}

const scopeFields = new Set(['productScope']);

// Admin web can deploy before the API adds productScope to research citations.
export const researchProductScopeSchemaCompatibility = new ErrorLink(({ error, operation, forward }) => {
  const registration = operation.operationName === 'ProductResearchJobWorkspace';
  if (!registration && operation.operationName !== 'AdminProductFeatureResearchWorkspace') return;
  const missing = getMissingGraphQLFields(error, 'ResearchAnchorGraph', scopeFields);
  if (!missing) return;

  const retry = {
    ...operation,
    client: operation.client,
    getContext: operation.getContext,
    setContext: operation.setContext,
    query: withoutGraphQLFields(operation.query, missing),
  };
  return new Observable(observer => {
    const subscription = forward(retry).subscribe({
      next: result => {
        const data = result.data;
        const workspace = data?.['adminProductFeatureResearch'];
        const job: ResearchJob | null | undefined = registration ? data?.['productResearchJob'] : workspace?.job;
        // A newer worker's draft needs its actual scope before the editor persists selections.
        const promptVersion = /^research-v(\d+)$/.exec(job?.result?.promptVersion ?? '');
        if (promptVersion && Number(promptVersion[1]) >= 3) {
          observer.error(new ResearchProductScopeUnavailableError());
          return;
        }
        if (registration && job) {
          observer.next({
            ...result,
            data: { ...data, productResearchJob: withLegacyProductScope(job) },
          });
          return;
        }
        if (!registration && job) {
          observer.next({
            ...result,
            data: {
              ...data,
              adminProductFeatureResearch: { ...workspace, job: withLegacyProductScope(job) },
            },
          });
          return;
        }
        observer.next(result);
      },
      error: failure => observer.error(failure),
      complete: () => observer.complete(),
    });
    return () => subscription.unsubscribe();
  });
});
