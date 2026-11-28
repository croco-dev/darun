import { type DocumentNode, Observable } from '@apollo/client';
import { CombinedGraphQLErrors, ServerError } from '@apollo/client/errors';
import { ErrorLink } from '@apollo/client/link/error';

const operations = new Map([
  ['MagazineOnAdminEditor', { root: 'tempMagazineBySlug', field: 'adminProductReferences', unavailable: null }],
  ['MagazineBySlugOnInfoSection', { root: 'magazineBySlug', field: 'featuredProducts', unavailable: [] }],
  ['MagazineOnMarkdown', { root: 'magazineBySlug', field: 'featuredProducts', unavailable: [] }],
]);

type Definition = Extract<DocumentNode['definitions'][number], { kind: 'OperationDefinition' }>;
type SelectionSet = Definition['selectionSet'];

function withoutField(selectionSet: SelectionSet, field: string): SelectionSet {
  return {
    ...selectionSet,
    selections: selectionSet.selections
      .filter(selection => selection.kind !== 'Field' || selection.name.value !== field)
      .map(selection =>
        'selectionSet' in selection && selection.selectionSet
          ? { ...selection, selectionSet: withoutField(selection.selectionSet, field) }
          : selection
      ),
  };
}

function missingMagazineField(error: unknown, field: string): boolean {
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
    errors[0]?.message === `Cannot query field "${field}" on type "Magazine".`
  );
}

// Vercel and the API deploy independently. Keep earlier article reads working
// until the API recognizes the new relation fields.
export const magazineProductSchemaCompatibility = new ErrorLink(({ error, operation, forward }) => {
  const setting = operation.operationName && operations.get(operation.operationName);
  if (!setting) return;
  const { root, field, unavailable } = setting;
  if (operation.operationType !== 'query' || !missingMagazineField(error, field)) return;

  const retry = {
    ...operation,
    client: operation.client,
    getContext: operation.getContext,
    setContext: operation.setContext,
    query: {
      ...operation.query,
      definitions: operation.query.definitions.map(definition =>
        definition.kind === 'OperationDefinition' || definition.kind === 'FragmentDefinition'
          ? { ...definition, selectionSet: withoutField(definition.selectionSet, field) }
          : definition
      ),
    },
  };
  return new Observable(observer => {
    const subscription = forward(retry).subscribe({
      next: result => {
        const data = result.data;
        const magazine = data?.[root];
        if (!magazine) {
          observer.next(result);
          return;
        }
        const updated = { ...magazine, [field]: unavailable };
        observer.next({
          ...result,
          data: { ...data, [root]: updated },
        });
      },
      error: failure => observer.error(failure),
      complete: () => observer.complete(),
    });
    return () => subscription.unsubscribe();
  });
});
