import { Observable } from '@apollo/client';
import { CombinedGraphQLErrors, ServerError } from '@apollo/client/errors';
import { ErrorLink } from '@apollo/client/link/error';

function getMissingDetailFields(error: unknown): Set<string> | null {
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
    const field =
      /^Cannot query field "(visibleText|capturedOn|appVersion|screenLocale)" on type "VisualScreenshot"\.(?: Did you mean .+\?)?$/.exec(
        error.message
      )?.[1];
    if (!field) return null;
    missing.add(field);
  }
  return missing;
}

export const screenshotDetailSchemaCompatibility = new ErrorLink(({ error, operation, forward }) => {
  if (operation.operationName !== 'VisualScreenshotOnDetail') return;
  const missing = getMissingDetailFields(error);
  if (!missing) return;

  const retry = {
    ...operation,
    client: operation.client,
    getContext: operation.getContext,
    setContext: operation.setContext,
    query: {
      ...operation.query,
      definitions: operation.query.definitions.map(definition => {
        if (definition.kind !== 'OperationDefinition') return definition;
        const root = definition.selectionSet;
        return {
          ...definition,
          selectionSet: {
            ...root,
            selections: root.selections.map(field => {
              if (field.kind !== 'Field' || field.name.value !== 'visualScreenshot' || !field.selectionSet)
                return field;
              return {
                ...field,
                selectionSet: {
                  ...field.selectionSet,
                  selections: field.selectionSet.selections.filter(
                    selection => selection.kind !== 'Field' || !missing.has(selection.name.value)
                  ),
                },
              };
            }),
          },
        };
      }),
    },
  };

  return new Observable(observer => {
    const subscription = forward(retry).subscribe({
      next: result => {
        const screenshot = result.data?.['visualScreenshot'];
        if (screenshot && typeof screenshot === 'object') {
          observer.next({
            ...result,
            data: {
              ...result.data,
              visualScreenshot: { ...screenshot, ...Object.fromEntries([...missing].map(field => [field, null])) },
            },
          });
        } else {
          observer.next(result);
        }
      },
      error: failure => observer.error(failure),
      complete: () => observer.complete(),
    });
    return () => subscription.unsubscribe();
  });
});
