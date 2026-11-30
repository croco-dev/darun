import { type DocumentNode, Observable } from '@apollo/client';
import { CombinedGraphQLErrors, ServerError } from '@apollo/client/errors';
import { ErrorLink } from '@apollo/client/link/error';

const publicReads = new Set([
  'ProductBySlugOnAlternativeProductList',
  'ProductBySlugOnProductAlternativePageMetadata',
  'ProductWithFeaturesOnProductAlternativeList',
  'ProductOnMarkdown',
  'ProductAlternativesOnMarkdown',
]);

type OperationDefinition = Extract<DocumentNode['definitions'][number], { kind: 'OperationDefinition' }>;
type SelectionSet = OperationDefinition['selectionSet'];

function legacyAlternatives(selectionSet: SelectionSet): SelectionSet {
  return {
    ...selectionSet,
    selections: selectionSet.selections.map(selection => {
      if (selection.kind !== 'Field' || selection.name.value !== 'productBySlug' || !selection.selectionSet) {
        return selection;
      }
      const productFields = selection.selectionSet;
      return {
        ...selection,
        selectionSet: {
          ...productFields,
          selections: productFields.selections.map(field => {
            if (field.kind !== 'Field' || field.name.value !== 'alternativeDetails' || !field.selectionSet)
              return field;
            const product = field.selectionSet.selections.find(
              node => node.kind === 'Field' && node.name.value === 'product'
            );
            if (product?.kind !== 'Field' || !product.selectionSet) return field;
            return {
              ...field,
              alias: field.alias ?? field.name,
              name: { kind: field.name.kind, value: 'alternatives' },
              selectionSet: product.selectionSet,
            };
          }),
        },
      };
    }),
  };
}

function isMissingAlternativeDetails(error: unknown): boolean {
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
    /^Cannot query field "alternativeDetails" on type "Product"\.(?: Did you mean .+\?)?$/.test(errors[0].message)
  );
}

// Web and API deploy independently. The legacy query still carries the published product list.
export const alternativeDetailsSchemaCompatibility = new ErrorLink(({ error, operation, forward }) => {
  if (operation.operationType !== 'query' || !operation.operationName || !publicReads.has(operation.operationName)) {
    return;
  }
  if (!isMissingAlternativeDetails(error)) return;

  const retry = {
    ...operation,
    client: operation.client,
    getContext: operation.getContext,
    setContext: operation.setContext,
    query: {
      ...operation.query,
      definitions: operation.query.definitions.map(definition =>
        definition.kind === 'OperationDefinition'
          ? { ...definition, selectionSet: legacyAlternatives(definition.selectionSet) }
          : definition
      ),
    },
  };

  return new Observable(observer => {
    const subscription = forward(retry).subscribe({
      next: result => {
        const data = result.data;
        const source: unknown = data?.['productBySlug'];
        if (
          !source ||
          typeof source !== 'object' ||
          !('alternativeDetails' in source) ||
          !Array.isArray(source.alternativeDetails)
        ) {
          observer.next(result);
          return;
        }
        observer.next({
          ...result,
          data: {
            ...data,
            productBySlug: {
              ...source,
              alternativeDetails: source.alternativeDetails.map((product: unknown) => ({
                __typename: 'ProductAlternative',
                product,
                reason: null,
                difference: null,
              })),
            },
          },
        });
      },
      error: failure => observer.error(failure),
      complete: () => observer.complete(),
    });
    return () => subscription.unsubscribe();
  });
});
