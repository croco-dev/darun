import type { ApolloServer } from '@apollo/server';
import { AuthRole } from '@darun/utils-apollo-server';
import postgres from 'postgres';
import { expect } from 'vitest';

export function openTestDatabase(
  url: string,
  database: 'darun_home_goal_resources' | 'darun_search_candidates' | 'darun_shortlists'
) {
  const target = new URL(url);
  if (
    !['postgres:', 'postgresql:'].includes(target.protocol) ||
    target.hostname !== '127.0.0.1' ||
    target.pathname !== `/${database}` ||
    target.search ||
    target.hash
  ) {
    throw new Error(`격리된 로컬 ${database} DB를 지정해 주세요.`);
  }
  return postgres(target.href, { connect_timeout: 5 });
}

export function adminRequests(getServer: () => ApolloServer, clientIp?: string) {
  async function execute(query: string, variables: Record<string, unknown>, admin = false) {
    const result = await getServer().executeOperation(
      { query, variables },
      { contextValue: { clientIp, getRoles: async () => (admin ? [AuthRole.Admin] : []) } }
    );
    if (result.body.kind !== 'single') throw new Error('단일 GraphQL 결과가 필요합니다.');
    return result.body.singleResult;
  }

  async function data(query: string, variables: Record<string, unknown>, admin = false) {
    const result = await execute(query, variables, admin);
    expect(result.errors).toBeUndefined();
    return result.data;
  }
  return { execute, data };
}
