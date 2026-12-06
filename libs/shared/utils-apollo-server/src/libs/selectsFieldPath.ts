import { getDirectiveValues, GraphQLIncludeDirective, GraphQLSkipDirective, Kind } from 'graphql';
import type { GraphQLResolveInfo, SelectionSetNode } from 'graphql';

export function selectsFieldPath(info: GraphQLResolveInfo, path: readonly string[]): boolean {
  const visitedFragments = new Set<string>();
  const selectsPath = (selectionSet: SelectionSetNode | undefined, depth = 0): boolean =>
    selectionSet?.selections.some(selection => {
      if (
        getDirectiveValues(GraphQLSkipDirective, selection, info.variableValues)?.if === true ||
        getDirectiveValues(GraphQLIncludeDirective, selection, info.variableValues)?.if === false
      ) {
        return false;
      }
      if (selection.kind === Kind.FIELD) {
        return (
          selection.name.value === path[depth] &&
          (depth === path.length - 1 || selectsPath(selection.selectionSet, depth + 1))
        );
      }
      if (selection.kind === Kind.INLINE_FRAGMENT) {
        return selectsPath(selection.selectionSet, depth);
      }
      const name = selection.name.value;
      const fragment = `${depth}:${name}`;
      if (visitedFragments.has(fragment)) {
        return false;
      }
      visitedFragments.add(fragment);
      return selectsPath(info.fragments[name]?.selectionSet, depth);
    }) ?? false;

  return info.fieldNodes.some(node => selectsPath(node.selectionSet));
}
