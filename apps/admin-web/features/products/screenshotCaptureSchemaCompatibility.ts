import { Observable, type DocumentNode } from '@apollo/client';
import { CombinedGraphQLErrors, ServerError } from '@apollo/client/errors';
import { ErrorLink } from '@apollo/client/link/error';
import { SCREENSHOT_CAPTURE_FIELDS } from './screenshotCaptureFields';

const captureFieldNames = new Set<string>(['captureImageUrl', ...SCREENSHOT_CAPTURE_FIELDS.map(field => field.name)]);
type SelectionSet = Extract<DocumentNode['definitions'][number], { kind: 'OperationDefinition' }>['selectionSet'];

function missingCaptureFields(error: unknown): Set<string> | null {
  let errors: unknown;
  if (CombinedGraphQLErrors.is(error)) errors = error.errors;
  else if (ServerError.is(error) && error.statusCode === 400) {
    try {
      errors = JSON.parse(error.bodyText).errors;
    } catch {
      return null;
    }
  }
  if (!Array.isArray(errors) || errors.length === 0) return null;
  const missing = new Set<string>();
  for (const error of errors) {
    if (error?.extensions?.code !== 'GRAPHQL_VALIDATION_FAILED' || typeof error?.message !== 'string') return null;
    const field = /^Cannot query field "([A-Za-z]+)" on type "Screenshot"\.(?: Did you mean .+\?)?$/.exec(
      error.message
    )?.[1];
    if (!field || !captureFieldNames.has(field)) return null;
    missing.add(field);
  }
  return missing;
}

function withoutFields(selectionSet: SelectionSet, missing: ReadonlySet<string>): SelectionSet {
  return {
    ...selectionSet,
    selections: selectionSet.selections
      .filter(selection => selection.kind !== 'Field' || !missing.has(selection.name.value))
      .map(selection =>
        selection.kind === 'Field' && selection.selectionSet
          ? { ...selection, selectionSet: withoutFields(selection.selectionSet, missing) }
          : selection
      ),
  };
}

// The admin web can deploy before the API. Keep the existing gallery actions available.
export const screenshotCaptureSchemaCompatibility = new ErrorLink(({ error, operation, forward }) => {
  if (operation.operationName !== 'GetProductScreenshotsOnDetailSection') return;
  const missing = missingCaptureFields(error);
  if (!missing) return;
  const retry = {
    ...operation,
    client: operation.client,
    getContext: operation.getContext,
    setContext: operation.setContext,
    query: {
      ...operation.query,
      definitions: operation.query.definitions.map(definition =>
        definition.kind === 'OperationDefinition'
          ? { ...definition, selectionSet: withoutFields(definition.selectionSet, missing) }
          : definition
      ),
    },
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
