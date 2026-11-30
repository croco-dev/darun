import { AuthChecker } from 'type-graphql';
import { GraphQLContext } from '../GraphQLContext';

export async function hasAnyAuthRole(context: GraphQLContext | undefined, roles: readonly string[]): Promise<boolean> {
  const userRoles = await context?.getRoles();
  return Array.isArray(userRoles) && userRoles.some(userRole => roles.includes(userRole));
}

export const createAuthChecker =
  (): AuthChecker<GraphQLContext> =>
  ({ context }, roles) =>
    hasAnyAuthRole(context, roles);
