import { Observable } from '@apollo/client';
import { ErrorLink } from '@apollo/client/link/error';
import { getMissingGraphQLFields, withoutGraphQLFields } from '@darun/utils-apollo-client/client';

const fields = new Set(['branchLabel', 'branchTargetScreenshotId']);

export const flowSchemaCompatibility = new ErrorLink(({ error, operation, forward }) => {
  if (operation.operationName !== 'VisualFlowOnDetail' || !getMissingGraphQLFields(error, 'VisualFlowStep', fields))
    return;
  const retry = {
    ...operation,
    client: operation.client,
    getContext: operation.getContext,
    setContext: operation.setContext,
    query: withoutGraphQLFields(operation.query, fields),
  };
  return new Observable(observer => {
    const subscription = forward(retry).subscribe({
      next(result) {
        const flow = result.data?.['visualFlow'];
        if (!Array.isArray(flow?.steps)) return observer.next(result);
        const steps = flow.steps.map((step: object) => ({
          ...step,
          branchLabel: null,
          branchTargetScreenshotId: null,
        }));
        observer.next({ ...result, data: { ...result.data, visualFlow: { ...flow, steps } } });
      },
      error: failure => observer.error(failure),
      complete: () => observer.complete(),
    });
    return () => subscription.unsubscribe();
  });
});
