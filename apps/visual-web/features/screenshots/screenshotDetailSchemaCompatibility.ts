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

const metadataArgs = new Set(['capturePeriod', 'screenLanguage', 'includeRelaxations']);
const metadataErrors = new Set([
  'Unknown type "VisualCapturePeriod".',
  'Cannot query field "relaxations" on type "VisualScreenshotConnection".',
  'Cannot query field "capturedOn" on type "VisualScreenshot".',
  ...[...metadataArgs].map(argument => `Unknown argument "${argument}" on field "Query.visualScreenshots".`),
]);
const noDisplayableOnly = 'Unknown argument "displayableOnly" on field "Query.visualScreenshots".';
const noBefore = 'Unknown argument "before" on field "Query.visualScreenshots".';

export function isLegacyScreenshotSearch(operation: string | undefined, error: unknown): boolean {
  const isForward = operation === 'VisualScreenshotsOnExplorer';
  if (!isForward && operation !== 'VisualScreenshotsBeforeOnDetail') return false;
  return (
    CombinedGraphQLErrors.is(error) &&
    error.errors.length > 0 &&
    error.errors.every(
      item =>
        item.extensions?.['code'] === 'GRAPHQL_VALIDATION_FAILED' &&
        (metadataErrors.has(item.message) ||
          item.message === noDisplayableOnly ||
          (!isForward && item.message === noBefore))
    )
  );
}

export const screenshotSearchSchemaCompatibility = new ErrorLink(({ error, operation, forward }) => {
  if (!isLegacyScreenshotSearch(operation.operationName, error) || !CombinedGraphQLErrors.is(error)) return;

  const messages = error.errors.map(item => item.message);
  if (messages.includes(noBefore)) return;
  const stripMetadata = messages.some(message => metadataErrors.has(message));
  // A request with an active filter must never return an unfiltered result on an older API.
  if (stripMetadata && (operation.variables['capturePeriod'] || operation.variables['screenLanguage'])) return;
  const excludedArgs = new Set(stripMetadata ? metadataArgs : []);
  if (messages.includes(noDisplayableOnly)) excludedArgs.add('displayableOnly');
  const excludedSelections = new Set(stripMetadata ? ['relaxations'] : []);
  const capturedOnMissing = messages.includes('Cannot query field "capturedOn" on type "VisualScreenshot".');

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
          variableDefinitions: definition.variableDefinitions?.filter(
            variable => !excludedArgs.has(variable.variable.name.value)
          ),
          selectionSet: {
            ...definition.selectionSet,
            selections: definition.selectionSet.selections.map(field =>
              field.kind === 'Field' && field.name.value === 'visualScreenshots' && field.selectionSet
                ? {
                    ...field,
                    arguments: field.arguments?.filter(argument => !excludedArgs.has(argument.name.value)),
                    selectionSet: {
                      ...field.selectionSet,
                      selections: field.selectionSet.selections
                        .filter(
                          selection => selection.kind !== 'Field' || !excludedSelections.has(selection.name.value)
                        )
                        .map(selection => {
                          if (selection.kind !== 'Field') return selection;
                          if (capturedOnMissing && selection.name.value === 'edges' && selection.selectionSet) {
                            return {
                              ...selection,
                              selectionSet: {
                                ...selection.selectionSet,
                                selections: selection.selectionSet.selections.map(node =>
                                  node.kind === 'Field' && node.name.value === 'node' && node.selectionSet
                                    ? {
                                        ...node,
                                        selectionSet: {
                                          ...node.selectionSet,
                                          selections: node.selectionSet.selections.filter(
                                            item => item.kind !== 'Field' || item.name.value !== 'capturedOn'
                                          ),
                                        },
                                      }
                                    : node
                                ),
                              },
                            };
                          }
                          return selection;
                        }),
                    },
                  }
                : field
            ),
          },
        };
      }),
    },
  });
});
