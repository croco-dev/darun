import { type DocumentNode, Observable } from '@apollo/client';
import { CombinedGraphQLErrors, ServerError } from '@apollo/client/errors';
import { ErrorLink } from '@apollo/client/link/error';

const operations = new Map([
  [
    'MagazineOnAdminEditor',
    {
      root: 'tempMagazineBySlug',
      fields: { adminProductReferences: null, seriesSettings: null, citations: null, prerequisites: null },
    },
  ],
  [
    'MagazineBySlugOnInfoSection',
    { root: 'magazineBySlug', fields: { featuredProducts: [], citations: [], changeReason: null, changedAt: null } },
  ],
  ['MagazineOnMarkdown', { root: 'magazineBySlug', fields: { featuredProducts: [] } }],
]);

type Definition = Extract<DocumentNode['definitions'][number], { kind: 'OperationDefinition' }>;
type SelectionSet = Definition['selectionSet'];

function withoutFields(selectionSet: SelectionSet, fields: ReadonlySet<string>): SelectionSet {
  return {
    ...selectionSet,
    selections: selectionSet.selections
      .filter(selection => selection.kind !== 'Field' || !fields.has(selection.name.value))
      .map(selection =>
        'selectionSet' in selection && selection.selectionSet
          ? { ...selection, selectionSet: withoutFields(selection.selectionSet, fields) }
          : selection
      ),
  };
}

function missingMagazineFields(error: unknown, knownFields: string[]): Set<string> | null {
  let errors: unknown;
  if (CombinedGraphQLErrors.is(error)) errors = error.errors;
  else if (ServerError.is(error) && error.statusCode === 400) {
    try {
      errors = JSON.parse(error.bodyText).errors;
    } catch {
      return null;
    }
  }
  if (!Array.isArray(errors) || !errors.length) return null;

  const missing = new Set<string>();
  for (const entry of errors) {
    const field = knownFields.find(field => entry?.message === `Cannot query field "${field}" on type "Magazine".`);
    if (!field || entry?.extensions?.code !== 'GRAPHQL_VALIDATION_FAILED') return null;
    missing.add(field);
  }
  return missing;
}

// Vercel and the API deploy independently. Keep earlier article reads working
// until the API recognizes the new relation fields.
export const magazineProductSchemaCompatibility = new ErrorLink(({ error, operation, forward }) => {
  const setting = operation.operationName && operations.get(operation.operationName);
  if (!setting) return;
  if (operation.operationType !== 'query') return;
  const { root, fields } = setting;
  const missing = missingMagazineFields(error, Object.keys(fields));
  if (!missing) return;
  const unavailable = Object.fromEntries(Object.entries(fields).filter(([field]) => missing.has(field)));

  const retry = {
    ...operation,
    client: operation.client,
    getContext: operation.getContext,
    setContext: operation.setContext,
    query: {
      ...operation.query,
      definitions: operation.query.definitions.map(definition =>
        definition.kind === 'OperationDefinition' || definition.kind === 'FragmentDefinition'
          ? { ...definition, selectionSet: withoutFields(definition.selectionSet, missing) }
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
        const updated = { ...magazine, ...unavailable };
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
