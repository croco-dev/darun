import { Observable } from '@apollo/client';
import { ErrorLink } from '@apollo/client/link/error';
import { getMissingGraphQLFields } from '@darun/utils-apollo-client/client';
import { withoutGraphQLFields } from './withoutGraphQLFields';

type ResearchJob = {
  canReuseSearch?: boolean;
  result?: { promptVersion?: string; features?: { anchors: object[]; availability?: object | null }[] } | null;
};

export class ResearchProductScopeUnavailableError extends Error {
  constructor() {
    super('새 조사 근거를 불러올 수 없습니다. 다시 시도해 주세요.');
    this.name = 'ResearchProductScopeUnavailableError';
  }
}

function withLegacyResearchFields(job: ResearchJob, missing: ReadonlySet<string>) {
  const legacyJob = missing.has('canReuseSearch') ? { ...job, canReuseSearch: false } : job;
  const result = job.result;
  if (!result?.features) return legacyJob;
  return {
    ...legacyJob,
    result: {
      ...result,
      ...(missing.has('heldFeatures') ? { heldFeatures: null } : {}),
      features: result.features.map(feature => ({
        ...feature,
        ...(missing.has('productScope')
          ? { anchors: feature.anchors.map(anchor => ({ ...anchor, productScope: null })) }
          : {}),
        ...(missing.has('scopeAnchors') ? { scopeAnchors: null } : {}),
        ...(missing.has('sourceComparisons') ? { sourceComparisons: null } : {}),
        ...(missing.has('availability') ? { availability: null } : {}),
        ...(missing.has('historicalAnchors') && feature.availability
          ? { availability: { ...feature.availability, historicalAnchors: null } }
          : {}),
      })),
    },
  };
}

const productScopeFields = new Map([
  ['ResearchAnchorGraph', new Set(['productScope'])],
  ['ResearchFeatureGraph', new Set(['scopeAnchors', 'sourceComparisons', 'availability'])],
  ['ResearchFeatureAvailabilityGraph', new Set(['historicalAnchors'])],
  ['ProductResearchDraftGraph', new Set(['heldFeatures'])],
  ['ProductResearchJob', new Set(['canReuseSearch'])],
]);
// Admin web can deploy before the API adds fields to research jobs and citations.
export const researchProductScopeSchemaCompatibility = new ErrorLink(({ error, operation, forward }) => {
  const registration = operation.operationName === 'ProductResearchJobWorkspace';
  if (!registration && operation.operationName !== 'AdminProductFeatureResearchWorkspace') return;
  const missing = getMissingGraphQLFields(error, productScopeFields);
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
        const version = Number(promptVersion?.[1]);
        if (
          (missing.has('productScope') && version >= 3) ||
          ((missing.has('availability') || missing.has('heldFeatures')) && version >= 6)
        ) {
          observer.error(new ResearchProductScopeUnavailableError());
          return;
        }
        if (registration && job) {
          observer.next({
            ...result,
            data: { ...data, productResearchJob: withLegacyResearchFields(job, missing) },
          });
          return;
        }
        if (!registration && job) {
          observer.next({
            ...result,
            data: {
              ...data,
              adminProductFeatureResearch: { ...workspace, job: withLegacyResearchFields(job, missing) },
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
