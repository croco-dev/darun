import type { DocumentNode } from '@apollo/client';

type SelectionSet = Extract<DocumentNode['definitions'][number], { kind: 'OperationDefinition' }>['selectionSet'];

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

export function withoutGraphQLFields(query: DocumentNode, missing: ReadonlySet<string>): DocumentNode {
  return {
    ...query,
    definitions: query.definitions.map(definition =>
      definition.kind === 'OperationDefinition'
        ? { ...definition, selectionSet: withoutFields(definition.selectionSet, missing) }
        : definition
    ),
  };
}
