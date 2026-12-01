import { Observable } from '@apollo/client';
import { CombinedGraphQLErrors, ServerError } from '@apollo/client/errors';
import { ErrorLink } from '@apollo/client/link/error';

function isMissingVisibleText(error: unknown) {
  let errors: unknown;
  if (CombinedGraphQLErrors.is(error)) errors = error.errors;
  else if (ServerError.is(error) && error.statusCode === 400) {
    try {
      errors = JSON.parse(error.bodyText).errors;
    } catch {
      return false;
    }
  }
  return (
    Array.isArray(errors) &&
    errors.length === 1 &&
    errors[0]?.extensions?.code === 'GRAPHQL_VALIDATION_FAILED' &&
    typeof errors[0]?.message === 'string' &&
    /^Cannot query field "visibleText" on type "VisualScreenshot"\.(?: Did you mean .+\?)?$/.test(errors[0].message)
  );
}

export const visibleTextSchemaCompatibility = new ErrorLink(({ error, operation, forward }) => {
  if (operation.operationName !== 'VisualScreenshotOnDetail' || !isMissingVisibleText(error)) return;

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
                    selection => selection.kind !== 'Field' || selection.name.value !== 'visibleText'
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
            data: { ...result.data, visualScreenshot: { ...screenshot, visibleText: null } },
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
