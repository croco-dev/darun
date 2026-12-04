import { Observable } from '@apollo/client';
import { ErrorLink } from '@apollo/client/link/error';
import { getMissingGraphQLFields } from '@darun/utils-apollo-client/client';
import { SCREENSHOT_CAPTURE_FIELDS } from './screenshotCaptureFields';
import { withoutGraphQLFields } from './withoutGraphQLFields';

const captureFieldNames = new Set<string>(['captureImageUrl', ...SCREENSHOT_CAPTURE_FIELDS.map(field => field.name)]);

// The admin web can deploy before the API. Keep the existing gallery actions available.
export const screenshotCaptureSchemaCompatibility = new ErrorLink(({ error, operation, forward }) => {
  if (operation.operationName !== 'GetProductScreenshotsOnDetailSection') return;
  const missing = getMissingGraphQLFields(error, 'Screenshot', captureFieldNames);
  if (!missing) return;
  const retry = {
    ...operation,
    client: operation.client,
    getContext: operation.getContext,
    setContext: operation.setContext,
    query: withoutGraphQLFields(operation.query, missing),
  };
  const emptyFields = Object.fromEntries([...missing].map(field => [field, null]));
  return new Observable(observer => {
    const subscription = forward(retry).subscribe({
      next: result => {
        const data = result.data;
        const product = data?.['tempProductBySlug'];
        if (!Array.isArray(product?.screenshots)) {
          observer.next(result);
          return;
        }
        const screenshots = product.screenshots.map(
          (screenshot: object | null) => screenshot && { ...screenshot, ...emptyFields }
        );
        observer.next({ ...result, data: { ...data, tempProductBySlug: { ...product, screenshots } } });
      },
      error: failure => observer.error(failure),
      complete: () => observer.complete(),
    });
    return () => subscription.unsubscribe();
  });
});
