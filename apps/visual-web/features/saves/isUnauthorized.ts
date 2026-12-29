import { CombinedGraphQLErrors } from '@apollo/client/errors';

export function isUnauthorized(error: unknown): boolean {
  return (
    CombinedGraphQLErrors.is(error) && error.errors.some(({ extensions }) => extensions?.code === 'UNAUTHENTICATED')
  );
}
