import 'reflect-metadata';
import { ApolloServer } from '@apollo/server';
import {
  ProductQueryResolver,
  VisualFlowQueryResolver,
  VisualSaveMutationResolver,
  VisualScreenshotQueryResolver,
} from '@darun/products-feature/server';
import { Cursor } from '@darun/utils-apollo-server';
import { buildSchemaSync } from 'type-graphql';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { formatServerError } from '../../../libs/shared/utils-apollo-server/src/libs/createServer/formatError';

const resolvers = [
  ProductQueryResolver,
  VisualFlowQueryResolver,
  VisualSaveMutationResolver,
  VisualScreenshotQueryResolver,
] as const;
const savedLists = {
  getMyVisualSavedScreenshotsUseCase: { execute: vi.fn() },
  getMyVisualSavedFlowsUseCase: { execute: vi.fn() },
};
const createServer = () =>
  new ApolloServer({
    schema: buildSchemaSync({
      resolvers: [...resolvers],
      container: {
        get: (resolver: { prototype: object }) => Object.assign(Object.create(resolver.prototype), savedLists),
      },
      authChecker: () => true,
    }),
    formatError: (formatted, error) => formatServerError(formatted, error, false),
  });

describe('이어 읽을 수 없는 커서', () => {
  let server: ReturnType<typeof createServer>;
  const readErrors = async (field: string) => {
    const { body } = await server.executeOperation(
      { query: `{ ${field} { pageInfo { hasNextPage } } }` },
      { contextValue: { getUserIdOrThrow: async () => 'reader' } }
    );
    if (body.kind !== 'single') throw new Error('Expected a single GraphQL response');
    return body.singleResult.errors;
  };

  beforeAll(async () => {
    vi.stubEnv('CURSOR_SIGNATURE_SECRET', 'invalid-page-cursor-test-only');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    server = createServer();
    await server.start();
  });
  afterAll(async () => {
    await server.stop();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it.each([
    'visualFlows(after: "expired")',
    'visualScreenshots(after: "expired")',
    'myVisualSavedFlows(after: "expired")',
    'myVisualSavedScreenshots(after: "expired")',
    'visualApps(after: "expired")',
    'productsByCategory(slug: "category", after: "expired")',
    'productsByTag(tagId: "tag", after: "expired")',
    'allProducts(first: 1, after: "expired")',
    'visualScreenshots(before: "expired")',
    'allProducts(last: 1, before: "expired")',
  ])('서명이 맞지 않으면 서버 장애가 아니라 잘못된 커서로 거절한다: %s', async field => {
    expect(await readErrors(field)).toMatchObject([{ extensions: { code: 'pagination/invalid-cursor' } }]);
  });

  it.each(['visualFlows', 'visualScreenshots', 'myVisualSavedFlows', 'myVisualSavedScreenshots'])(
    '다른 목록에서 받은 커서도 잘못된 커서로 거절한다: %s',
    async list => {
      const after = Cursor.encode({ scope: 'another-list' }, ['scope']);
      expect(await readErrors(`${list}(after: "${after}")`)).toMatchObject([
        { extensions: { code: 'pagination/invalid-cursor' } },
      ]);
    }
  );

  it('커서 서명 키가 없으면 잘못된 커서가 아니라 서버 오류로 남긴다', async () => {
    const after = Cursor.encode({ id: '01M4J60S333ZQJYAFX4RA6SBWM' }, ['id']);
    vi.stubEnv('CURSOR_SIGNATURE_SECRET', '');
    try {
      expect(await readErrors(`visualFlows(after: "${after}")`)).toMatchObject([
        { extensions: { code: 'INTERNAL_SERVER_ERROR' } },
      ]);
    } finally {
      vi.stubEnv('CURSOR_SIGNATURE_SECRET', 'invalid-page-cursor-test-only');
    }
  });
});
