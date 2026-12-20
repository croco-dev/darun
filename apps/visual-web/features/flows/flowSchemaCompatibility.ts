import { Observable } from '@apollo/client';
import { ErrorLink } from '@apollo/client/link/error';
import { getMissingGraphQLFields, withoutGraphQLFields } from '@darun/utils-apollo-client/client';

const study = ['studyQuestion', 'studyExplanation', 'studyTargetScreenshotId'];
const fields = new Set(['branchLabel', 'branchTargetScreenshotId', ...study]);

export const flowSchemaCompatibility = new ErrorLink(({ error, operation, forward }) => {
  if (operation.operationName !== 'VisualFlowOnDetail') return;
  const missing = getMissingGraphQLFields(error, 'VisualFlowStep', fields);
  if (!missing) return;
  const omitted = missing.has('branchLabel') || missing.has('branchTargetScreenshotId') ? fields : new Set(study);
  const empty = Object.fromEntries([...omitted].map(field => [field, null]));
  const retry = {
    ...operation,
    client: operation.client,
    getContext: operation.getContext,
    setContext: operation.setContext,
    query: withoutGraphQLFields(operation.query, omitted),
  };
  return new Observable(observer => {
    const subscription = forward(retry).subscribe({
      next(result) {
        const flow = result.data?.['visualFlow'];
        if (!Array.isArray(flow?.steps)) return observer.next(result);
        const steps = flow.steps.map((step: object) => ({
          ...step,
          ...empty,
        }));
        observer.next({ ...result, data: { ...result.data, visualFlow: { ...flow, steps } } });
      },
      error: failure => observer.error(failure),
      complete: () => observer.complete(),
    });
    return () => subscription.unsubscribe();
  });
});
