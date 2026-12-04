import { CombinedGraphQLErrors, ServerError } from '@apollo/client/errors';

const missingFieldMessage =
  /^Cannot query field "([_A-Za-z][_0-9A-Za-z]*)" on type "([_A-Za-z][_0-9A-Za-z]*)"\.(?: Did you mean .+\?)?$/;

type FieldsByType = ReadonlyMap<string, ReadonlySet<string>>;

export function getMissingGraphQLFields(
  error: unknown,
  typeName: string,
  allowedFields: ReadonlySet<string>
): Set<string> | null;
export function getMissingGraphQLFields(error: unknown, fieldsByType: FieldsByType): Set<string> | null;
export function getMissingGraphQLFields(
  error: unknown,
  typeNameOrFields: string | FieldsByType,
  allowedFields?: ReadonlySet<string>
): Set<string> | null {
  let errors: unknown;
  if (CombinedGraphQLErrors.is(error)) errors = error.errors;
  else if (ServerError.is(error) && error.statusCode === 400) {
    try {
      errors = JSON.parse(error.bodyText).errors;
    } catch {
      return null;
    }
  }
  if (!Array.isArray(errors) || errors.length === 0) return null;

  const missing = new Set<string>();
  for (const entry of errors) {
    if (entry?.extensions?.code !== 'GRAPHQL_VALIDATION_FAILED' || typeof entry?.message !== 'string') return null;
    const match = missingFieldMessage.exec(entry.message);
    if (!match) return null;
    const fields =
      typeof typeNameOrFields === 'string'
        ? match[2] === typeNameOrFields
          ? allowedFields
          : undefined
        : typeNameOrFields.get(match[2]);
    if (!fields?.has(match[1])) return null;
    missing.add(match[1]);
  }
  return missing;
}
