import { ApolloLink, Observable } from '@apollo/client';

const sourceMutations = new Set([
  'addProductLink',
  'addProductScreenshot',
  'applyProductDescriptionCandidate',
  'createProductFeature',
  'createProductFlow',
  'deleteProductFlow',
  'deleteProductScreenshot',
  'editProduct',
  'publishProduct',
  'updateProductCategories',
  'updateProductFeature',
  'updateProductFlow',
  'updateProductLink',
  'updateProductScreenshot',
  'updateProductTags',
]);
const searchMutations = new Set(['indexProduct', 'retryProductContentSync']);

export const productContentReviewRefreshLink = new ApolloLink((operation, forward) => {
  if (operation.operationType !== 'mutation') return forward(operation);

  const definition = operation.query.definitions.find(
    entry => entry.kind === 'OperationDefinition' && entry.name?.value === operation.operationName
  );
  if (definition?.kind !== 'OperationDefinition') return forward(operation);
  const updatesSource = definition.selectionSet.selections.some(
    selection => selection.kind === 'Field' && sourceMutations.has(selection.name.value)
  );
  const updatesSearch = definition.selectionSet.selections.some(
    selection => selection.kind === 'Field' && searchMutations.has(selection.name.value)
  );
  if (!updatesSource && !updatesSearch) return forward(operation);

  return new Observable(observer =>
    forward(operation).subscribe({
      next(result) {
        observer.next(result);
        if (!result.data || result.errors?.length) return;
        for (const query of operation.client.getObservableQueries('active')) {
          if (
            query.queryName === 'AdminProductVisibility' ||
            (updatesSource && query.queryName === 'AdminProductContentReviewDetail')
          ) {
            void query.reobserve({ context: { ...query.options.context, queryDeduplication: false } }).catch(() => {});
          }
        }
      },
      error: error => observer.error(error),
      complete: () => observer.complete(),
    })
  );
});
