import 'reflect-metadata';
import type { PostgresqlProductTagDictionary } from '@darun/products-datasource';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AdminProductTagsResolver } from '../src/app/graphql/AdminProductTags.resolver';

describe('product tag dictionary GraphQL access', () => {
  const search = vi.fn(() => []);
  const findAliases = vi.fn(() => []);
  const preview = vi.fn();
  const merge = vi.fn(() => 2);
  const resolver = new AdminProductTagsResolver({
    search,
    findAliases,
    preview,
    merge,
  } as unknown as PostgresqlProductTagDictionary);
  const server = createServer({
    options: {
      resolvers: [AdminProductTagsResolver],
      container: { get: () => resolver },
      authChecker: createAuthChecker(),
    },
    config: { playground: false },
  });
  const pair = '{representativeId: "representative", sourceId: "alias"}';
  const mutation = `mutation ($key: String!) { mergeAdminProductTags(pair: ${pair}, previewKey: $key) }`;
  const key = 'a'.repeat(64);

  beforeAll(async () => server.start());
  afterAll(async () => server.stop());

  async function run(query: string, roles: AuthRole[], variables?: Record<string, unknown>) {
    const { body } = await server.executeOperation(
      { query, variables },
      { contextValue: { getRoles: async () => roles } }
    );
    if (body.kind !== 'single') throw new Error('Expected single GraphQL result');
    return body.singleResult;
  }

  it('requires Admin for search, exact alias resolution, preview and merge', async () => {
    const reads = [
      '{ adminProductTagSearch(query: "alias") { id } }',
      '{ adminProductTagAliases(names: ["alias"]) { name } }',
      `{ adminProductTagMergePreview(pair: ${pair}) { previewKey } }`,
    ];
    for (const operation of [...reads, mutation]) {
      const result = await run(operation, [], operation === mutation ? { key } : undefined);
      expect(result.errors).toMatchObject([{ extensions: { code: 'UNAUTHORIZED' } }]);
    }
    expect(search).not.toHaveBeenCalled();
    expect(findAliases).not.toHaveBeenCalled();
    expect(preview).not.toHaveBeenCalled();
    expect(merge).not.toHaveBeenCalled();
  });

  it('finds a tag when the query arrives as decomposed Hangul', async () => {
    const query = 'query ($query: String!) { adminProductTagSearch(query: $query) { id } }';
    await run(query, [AuthRole.Admin], { query: '협업'.normalize('NFD') });
    expect(search).toHaveBeenLastCalledWith('협업');
  });

  it('rejects unreviewed merge input and returns the affected count for a valid Admin request', async () => {
    const bad = await run(mutation, [AuthRole.Admin], { key: 'stale' });
    expect(bad.errors).toMatchObject([{ extensions: { code: 'BAD_USER_INPUT' } }]);
    expect(merge).not.toHaveBeenCalled();
    const good = await run(mutation, [AuthRole.Admin], { key });
    expect(good).toMatchObject({ data: { mergeAdminProductTags: 2 } });
    expect(merge).toHaveBeenCalledWith('representative', 'alias', key);
  });

  it('accepts the stored tag limit in Unicode characters', async () => {
    const query = 'query ($names: [String!]!) { adminProductTagAliases(names: $names) { name } }';
    const alias = '🖼'.repeat(100);
    expect((await run(query, [AuthRole.Admin], { names: [alias] })).errors).toBeUndefined();
    expect(findAliases).toHaveBeenCalledWith([alias]);
    const tooLong = await run(query, [AuthRole.Admin], { names: [alias + 'a'] });
    expect(tooLong.errors).toMatchObject([{ extensions: { code: 'BAD_USER_INPUT' } }]);
  });
});
