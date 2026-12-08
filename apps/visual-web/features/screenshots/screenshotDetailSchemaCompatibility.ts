import { Observable } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { ErrorLink } from '@apollo/client/link/error';
import { getMissingGraphQLFields } from '@darun/utils-apollo-client/client';

const patternExamplesField = new Set(['visualScreenshotPatternExamples']);

export function isScreenshotPatternExamplesSchemaMissing(error: unknown): boolean {
  return getMissingGraphQLFields(error, 'Query', patternExamplesField) !== null;
}

const detailFields = new Set(['visibleText', 'capturedOn', 'appVersion', 'screenLocale']);

export const screenshotDetailSchemaCompatibility = new ErrorLink(({ error, operation, forward }) => {
  if (operation.operationName !== 'VisualScreenshotOnDetail') return;
  const missing = getMissingGraphQLFields(error, 'VisualScreenshot', detailFields);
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

export function isLegacyScreenshotSearch(operation: string | undefined, error: unknown): boolean {
  const isForward = operation === 'VisualScreenshotsOnExplorer';
  if (!isForward && operation !== 'VisualScreenshotsBeforeOnDetail') return false;
  return (
    CombinedGraphQLErrors.is(error) &&
    error.errors.length > 0 &&
    error.errors.every(
      item =>
        item.extensions?.['code'] === 'GRAPHQL_VALIDATION_FAILED' &&
        (item.message === 'Unknown argument "displayableOnly" on field "Query.visualScreenshots".' ||
          (!isForward && item.message === 'Unknown argument "before" on field "Query.visualScreenshots".'))
    )
  );
}

export const screenshotSearchSchemaCompatibility = new ErrorLink(({ error, operation, forward }) => {
  if (
    operation.operationName !== 'VisualScreenshotsOnExplorer' ||
    !isLegacyScreenshotSearch(operation.operationName, error)
  )
    return;

  return forward({
    ...operation,
    client: operation.client,
    getContext: operation.getContext,
    setContext: operation.setContext,
    query: {
      ...operation.query,
      definitions: operation.query.definitions.map(definition => {
        if (definition.kind !== 'OperationDefinition') return definition;
        return {
          ...definition,
          selectionSet: {
            ...definition.selectionSet,
            selections: definition.selectionSet.selections.map(field =>
              field.kind === 'Field' && field.name.value === 'visualScreenshots'
                ? {
                    ...field,
                    arguments: field.arguments?.filter(argument => argument.name.value !== 'displayableOnly'),
                  }
                : field
            ),
          },
        };
      }),
    },
  });
});
