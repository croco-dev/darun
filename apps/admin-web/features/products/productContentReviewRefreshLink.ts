import { ApolloLink, Observable, type ApolloClient } from '@apollo/client';

const sourceMutations = new Set([
  'addProductLink',
  'addProductScreenshot',
  'applyProductDescriptionCandidate',
  'applyProductFeatureResearch',
  'createProductFeature',
  'createProductFlow',
  'deleteProductFlow',
  'deleteProductScreenshot',
  'editProduct',
  'publishAdminProductContentDraft',
  'publishProduct',
  'replaceProductScreenshotImage',
  'restoreAdminProductContent',
  'setProductFeatureArchived',
  'updateProductCategories',
  'updateProductFeature',
  'updateProductFlow',
  'updateProductLink',
  'updateProductScreenshot',
  'updateProductTags',
]);
const sourceQueries = new Set([
  'AdminProductContentReviewDetail',
  'AdminProductContentDraftState',
  'AdminProductPublishReviewOnProductPublishReview',
  'ProductContentSyncStatusOnIndexProductButton',
]);
const visibilityMutations = new Set([
  'indexProduct',
  'registerProductCompany',
  'reorderProductScreenshots',
  'replaceFeatureScreenshotReferences',
  'retryProductContentSync',
  'setProductAlternativeExclusion',
  'updateAlternativeProduct',
]);

export function refreshProductContentReviewQueries(client: ApolloClient, updatesSource: boolean) {
  for (const query of client.getObservableQueries('active')) {
    if (
      query.queryName === 'AdminProductVisibility' ||
      (updatesSource && query.queryName && sourceQueries.has(query.queryName))
    ) {
      void query.reobserve({ context: { ...query.options.context, queryDeduplication: false } }).catch(() => {});
    }
  }
}

export const productContentReviewRefreshLink = new ApolloLink((operation, forward) => {
  if (operation.operationType !== 'mutation') return forward(operation);

  const definition = operation.query.definitions.find(
    entry => entry.kind === 'OperationDefinition' && entry.name?.value === operation.operationName
  );
  if (definition?.kind !== 'OperationDefinition') return forward(operation);
  const updatesSource = definition.selectionSet.selections.some(
    selection => selection.kind === 'Field' && sourceMutations.has(selection.name.value)
  );
  const updatesVisibility = definition.selectionSet.selections.some(
    selection => selection.kind === 'Field' && visibilityMutations.has(selection.name.value)
  );
  if (!updatesSource && !updatesVisibility) return forward(operation);

  return new Observable(observer =>
    forward(operation).subscribe({
      next(result) {
        observer.next(result);
        if (!result.data || result.errors?.length) return;
        refreshProductContentReviewQueries(operation.client, updatesSource);
      },
      error: error => observer.error(error),
      complete: () => observer.complete(),
    })
  );
});
