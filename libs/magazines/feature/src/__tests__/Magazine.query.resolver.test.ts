import 'reflect-metadata';

vi.mock('typedi', () => ({
  Inject: () => () => {},
  Service: () => () => {},
  Token: class Token {},
}));

const { decodeCursor } = vi.hoisted(() => ({ decodeCursor: vi.fn() }));
vi.mock('@darun/utils-apollo-server', () => ({
  PageInfo: class PageInfo {},
  Cursor: { encode: () => 'signed-cursor', decode: decodeCursor },
  AuthRole: { Admin: 'Admin' },
}));

vi.mock('type-graphql', () => {
  const methodDecorator = () => (_target: object, _key: string, descriptor: PropertyDescriptor) => descriptor;
  return {
    Arg: () => () => vi.fn(),
    Authorized: methodDecorator,
    Ctx: () => () => vi.fn(),
    FieldResolver: methodDecorator,
    Info: () => () => vi.fn(),
    Mutation: methodDecorator,
    ObjectType: () => () => {},
    Field: () => () => {},
    InputType: () => () => {},
    Query: methodDecorator,
    Resolver: () => () => {},
    Root: () => () => vi.fn(),
    ID: class ID {},
    Int: class Int {},
    registerEnumType: () => {},
  };
});

import { Magazine } from '@darun/magazines-domain';
import { describe, expect, it, vi } from 'vitest';
import { MagazineQueryResolver } from '../Magazine.query.resolver';

function createTestMagazine(overrides: Partial<ConstructorParameters<typeof Magazine>[0]> = {}) {
  return new Magazine({
    id: 'mag-1',
    slug: 'slug-1',
    title: '테스트 매거진',
    backgroundImageUrl: 'https://example.com/bg.png',
    authorId: 'author-1',
    publishedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  });
}

function createResolver() {
  const getPublishedMagazine = { execute: vi.fn() };
  const getMagazine = { execute: vi.fn() };
  const getProfile = { execute: vi.fn() };
  const getMagazineList = { execute: vi.fn() };
  const getPublishedMagazineList = { execute: vi.fn() };

  const resolver = new MagazineQueryResolver(
    getPublishedMagazine as never,
    getMagazine as never,
    getProfile as never,
    getMagazineList as never,
    getPublishedMagazineList as never
  );

  return {
    resolver,
    getPublishedMagazine,
    getMagazine,
    getProfile,
    getMagazineList,
    getPublishedMagazineList,
  };
}

describe('MagazineQueryResolver', () => {
  describe('publishedMagazines', () => {
    it('발행된 매거진 페이지를 connection으로 반환한다', async () => {
      const { resolver, getPublishedMagazineList } = createResolver();
      const magazines = [
        createTestMagazine({ id: 'mag-1', slug: 'first' }),
        createTestMagazine({ id: 'mag-2', slug: 'second' }),
      ];
      getPublishedMagazineList.execute.mockResolvedValue({
        items: magazines.map(magazine => ({
          magazine,
          position: {
            id: magazine.id,
            publishedAt: '2026-01-01T00:00:00.000000',
          },
        })),
        hasNextPage: false,
      });

      const result = await resolver.publishedMagazines();

      expect(getPublishedMagazineList.execute).toHaveBeenCalled();
      expect(result.edges.map(edge => edge.node)).toEqual(magazines);
      expect(result.pageInfo.hasNextPage).toBe(false);
    });
  });

  describe('publishedMagazines cursor', () => {
    const position = { publishedAt: '2026-01-01T00:00:00.000000', id: 'mag-1' };

    it.each([
      ['다른 목록에서 받은', () => ({ kind: 'published-magazines-by-author:other', ...position })],
      [
        '위조된',
        () => {
          throw new Error('pagination/invalid-cursor');
        },
      ],
    ])('%s 커서는 커서 오류로 거절한다', async (_name, decode) => {
      const { resolver, getPublishedMagazineList } = createResolver();
      decodeCursor.mockImplementation(decode);
      await expect(resolver.publishedMagazines(24, 'cursor')).rejects.toMatchObject({
        code: 'pagination/invalid-cursor',
      });
      expect(getPublishedMagazineList.execute).not.toHaveBeenCalled();
    });

    it('커서를 확인하지 못한 서버 오류는 커서 거절로 바꾸지 않는다', async () => {
      const { resolver } = createResolver();
      const failure = new Error('missing signing key');
      decodeCursor.mockImplementation(() => {
        throw failure;
      });
      await expect(resolver.publishedMagazines(24, 'cursor')).rejects.toBe(failure);
    });
  });

  describe('magazineBySlug', () => {
    it('슬러그로 발행된 매거진을 조회한다', async () => {
      const { resolver, getPublishedMagazine } = createResolver();
      const magazine = createTestMagazine({ slug: 'test-slug' });
      getPublishedMagazine.execute.mockResolvedValue(magazine);

      const result = await resolver.magazineBySlug('test-slug');

      expect(getPublishedMagazine.execute).toHaveBeenCalledWith({ slug: 'test-slug' });
      expect(result).toEqual(magazine);
    });
  });
});
