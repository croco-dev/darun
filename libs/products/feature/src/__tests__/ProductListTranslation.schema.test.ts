// @vitest-environment node
import 'reflect-metadata';
import { Product } from '@darun/products-domain';
import { TranslationService, type TranslationRepository } from '@darun/translation-domain';
import type * as GraphQL from 'graphql';
import { buildSchemaSync } from 'type-graphql';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import {
  ProductBySlugOnProductInformationDocument,
  ProductBySlugOnProductSummaryDocument,
  RankedProductsOnRankedProductListDocument,
  RecentProductsOnRecentProductListDocument,
  SearchProductsOnSearchProductListDocument,
} from '../../../../__generated__/graphql';
import * as sourceHash from '../../../../translation/domain/src/utils/sourceHash';
import { ProductQueryResolver } from '../Product.query.resolver';

const { execute, graphql } = createRequire(`${process.cwd()}/package.json`)('graphql') as typeof GraphQL;

function fixture() {
  const products = Array.from(
    { length: 24 },
    (_, index) =>
      new Product({
        id: `p${index}`,
        name: `이름 ${index}`,
        slug: `product-${index}`,
        summary: `요약 ${index}`,
        description: `본문 ${index} ${'긴 본문 '.repeat(10000)}`,
        logoUrl: '',
      })
  );
  const rows = products.flatMap((product, index) =>
    (['name', 'summary', 'description'] as const).map(field => ({
      id: `${product.id}:${field}`,
      entityType: 'Product',
      entityId: product.id,
      locale: 'en',
      field,
      value: `English ${field} ${index}`,
      // One stale body and one absent body distinguish freshness fallback from translation.
      sourceHash: sourceHash.computeSourceHash(index === 1 ? 'old' : product[field]!, field),
      createdAt: new Date(0),
      updatedAt: new Date(0),
    }))
  );
  const findMany = vi
    .fn<TranslationRepository['findMany']>()
    .mockImplementation(async ({ entities }) =>
      rows.filter(
        row =>
          entities.some(entity => entity.entityId === row.entityId && entity.field === row.field) &&
          !(row.entityId === 'p2' && row.field === 'description')
      )
    );
  const findProductOverrides = vi.fn<TranslationRepository['findProductOverrides']>().mockResolvedValue([]);
  const translationRepository: TranslationRepository = {
    findMany,
    findOne: vi.fn(),
    findProductOverrides,
    findProductsByName: vi.fn<TranslationRepository['findProductsByName']>().mockResolvedValue([]),
    findByEntity: vi.fn(),
    upsert: vi.fn(),
    upsertMany: vi.fn(),
  };
  const unused = undefined!;
  const resolver = new ProductQueryResolver(
    { execute: vi.fn().mockResolvedValue(products) } as never,
    { execute: vi.fn().mockResolvedValue(products) } as never,
    unused,
    unused,
    { execute: vi.fn(async args => (args.ids ? products : products[0])) } as never,
    unused,
    { execute: vi.fn().mockResolvedValue(null) } as never,
    unused,
    unused,
    unused,
    unused,
    { execute: vi.fn(async () => products.map(({ id }) => ({ id }))) } as never,
    unused,
    { execute: vi.fn().mockResolvedValue(42) } as never,
    { execute: vi.fn(async () => ({ products, getTotalCount: async () => products.length })) } as never,
    new TranslationService(translationRepository),
    unused,
    {
      findVisualAppCover: vi.fn().mockResolvedValue(null),
      findPublishedByRegisteredName: vi.fn().mockResolvedValue([]),
    } as never
  );
  const schema = buildSchemaSync({
    resolvers: [ProductQueryResolver],
    authChecker: () => true,
    container: { get: () => resolver },
  });
  const hash = vi.spyOn(sourceHash, 'computeSourceHash');
  return {
    products,
    rows,
    findMany,
    findProductOverrides,
    hash,
    run: (source: string, variableValues?: Record<string, unknown>) => graphql({ schema, source, variableValues }),
    runCard: (document: GraphQL.DocumentNode, locale: string) =>
      execute({ schema, document, variableValues: { locale } }),
    runDetail: (document: GraphQL.DocumentNode, locale: string) =>
      execute({ schema, document, variableValues: { slug: 'product-0', locale } }),
    search: () =>
      execute({
        schema,
        document: SearchProductsOnSearchProductListDocument,
        variableValues: { query: 'editor', locale: 'en' },
      }),
  };
}

beforeEach(() => vi.stubEnv('CURSOR_SIGNATURE_SECRET', 'product-list-translation-test'));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('상품 카드 목록의 선택적 본문 번역', () => {
  it.each([
    ['recentProducts', RecentProductsOnRecentProductListDocument],
    ['rankedProducts', RankedProductsOnRankedProductListDocument],
  ] as const)('실제 %s 카드 문서는 본문 번역을 읽거나 hash하지 않는다', async (field, document) => {
    const { runCard, findMany, findProductOverrides, hash, products } = fixture();
    const result = await runCard(document, 'en');
    expect(result.errors).toBeUndefined();
    const cards = result.data?.[field] as Array<{
      id: string;
      name: string;
      summary: string;
      slug: string;
    }>;
    expect(cards).toHaveLength(24);
    expect(cards[0]).toMatchObject({
      id: 'p0',
      name: 'English name 0',
      summary: 'English summary 0',
      slug: 'product-0',
    });
    expect(cards.map(card => card.id)).toEqual(Array.from({ length: 24 }, (_, index) => `p${index}`));
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany.mock.calls[0][0].entities).toHaveLength(48);
    expect(findMany.mock.calls[0][0].entities.some(entry => entry.field === 'description')).toBe(false);
    expect(findProductOverrides).toHaveBeenCalledExactlyOnceWith(findMany.mock.calls[0][0].entities);
    expect(hash.mock.calls.some(([, field]) => field === 'description')).toBe(false);
    expect(hash).toHaveBeenCalledTimes(48);
    const korean = await runCard(document, 'ko');
    expect(korean.errors).toBeUndefined();
    expect(korean.data?.[field]).toEqual(
      products.map(product => ({
        id: product.id,
        name: product.name,
        slug: product.slug,
        logoUrl: product.logoUrl,
        summary: product.summary,
        tags: [],
      }))
    );
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it.each(['ko', 'en'])('상품 상세의 요약 카드와 본문은 필요한 필드만 요청한다 (%s)', async locale => {
    const { runDetail, findMany, findProductOverrides, products } = fixture();
    const card = await runDetail(ProductBySlugOnProductInformationDocument, locale);
    expect(card.errors).toBeUndefined();

    if (locale === 'en') {
      expect(findMany).toHaveBeenCalledTimes(1);
      const requested = findMany.mock.calls[0][0].entities;
      expect(requested.map(entry => entry.field).sort()).toEqual(['name', 'summary']);
      expect(findProductOverrides).toHaveBeenCalledExactlyOnceWith(requested);
    } else {
      expect(findMany).not.toHaveBeenCalled();
      expect(findProductOverrides).not.toHaveBeenCalled();
    }

    expect(Object.keys(card.data?.productBySlug ?? {})).not.toContain('description');
    expect(card.data?.productBySlug).toEqual({
      id: 'p0',
      name: locale === 'en' ? 'English name 0' : products[0].name,
      summary: locale === 'en' ? 'English summary 0' : products[0].summary,
      logoUrl: products[0].logoUrl,
      tags: [],
    });

    const body = await runDetail(ProductBySlugOnProductSummaryDocument, locale);
    expect(body.errors).toBeUndefined();
    expect(body.data?.productBySlug).toEqual({
      id: 'p0',
      description: locale === 'en' ? 'English description 0' : products[0].description,
    });
    if (locale === 'en') {
      expect(findMany).toHaveBeenCalledTimes(2);
      expect(findMany.mock.calls[1][0].entities).toContainEqual({ entityId: 'p0', field: 'description' });
    }
  });

  it.each([
    'product(id: "p0", locale: "en") { name }',
    'productBySlug(slug: "product-0", locale: "en") { name }',
    'productsByCategory(slug: "editor", locale: "en") { edges { node { name } } }',
  ])('본문을 선택하지 않은 조회에서 교정 본문을 읽지 않는다: %s', async selection => {
    const { run, findMany, findProductOverrides } = fixture();
    const result = await run(`{ ${selection} }`);
    expect(result.errors).toBeUndefined();
    const requested = findMany.mock.calls[0][0].entities;
    expect(requested.length).toBeGreaterThan(0);
    expect(requested.every(entry => entry.field !== 'description')).toBe(true);
    expect(findProductOverrides).toHaveBeenCalledExactlyOnceWith(requested);
  });

  it('실제 검색 카드 문서는 교정 본문을 읽지 않는다', async () => {
    const { search, findProductOverrides } = fixture();
    const result = await search();
    expect(result.errors).toBeUndefined();
    expect(result.data).toMatchObject({
      productSearchResults: expect.arrayContaining([
        expect.objectContaining({ product: expect.objectContaining({ name: 'English name 0' }) }),
      ]),
    });
    const requested = findProductOverrides.mock.calls[0][0];
    expect(requested).toHaveLength(48);
    expect(requested.every(entry => entry.field !== 'description')).toBe(true);
  });

  it('분류 목록의 fragment에서 선택한 본문은 번역한다', async () => {
    const { run, findProductOverrides } = fixture();
    const result = await run(`{
      productsByCategory(slug: "editor", locale: "en") { edges { node { ...Body } } }
    }
    fragment Body on Product { text: description }`);
    expect(result.errors).toBeUndefined();
    expect(result.data).toMatchObject({
      productsByCategory: { edges: expect.arrayContaining([{ node: { text: 'English description 0' } }]) },
    });
    expect(findProductOverrides.mock.calls[0][0]).toContainEqual({ entityId: 'p0', field: 'description' });
  });

  it.each(['recentProducts', 'rankedProducts'])('alias와 중첩 fragment의 %s 본문을 한 번에 번역한다', async field => {
    const { run, products, findMany } = fixture();
    const result = await run(`{
      list: ${field}(first: 24, locale: "en") { id ...Body }
    }
    fragment Body on Product { ... on Product { text: description } }`);
    expect(result.errors).toBeUndefined();
    const list = result.data?.list as Array<{ text: string }>;
    expect(list[0].text).toBe('English description 0');
    expect(list[1].text).toBe(products[1].description);
    expect(list[2].text).toBe(products[2].description);
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany.mock.calls[0][0].entities.filter(entry => entry.field === 'description')).toHaveLength(24);
  });

  it.each([
    'description @skip(if: $skip)',
    '...Body @include(if: $include)',
    '... on Product @skip(if: $skip) { description }',
  ])('실행에서 제외된 본문은 번역하지 않는다: %s', async selection => {
    const { run, findMany } = fixture();
    const variable = selection.includes('$skip') ? '$skip: Boolean! = true' : '$include: Boolean! = false';
    const result = await run(`query(${variable}) {
      recentProducts(first: 24, locale: "en") { id ${selection} }
    } ${selection.includes('...Body') ? 'fragment Body on Product { description }' : ''}`);
    expect(result.errors).toBeUndefined();
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(
      findMany.mock.calls.flatMap(([params]) => params.entities).some(entry => entry.field === 'description')
    ).toBe(false);
  });

  it('동일 필드의 합쳐진 selection과 변수 변경을 반영하며 요청 사이에 번역을 캐시하지 않는다', async () => {
    const { run, rows, findMany } = fixture();
    const source = `query($include: Boolean!) {
      recentProducts(first: 24, locale: "en") { id }
      recentProducts(first: 24, locale: "en") { text: description @include(if: $include) }
    }`;
    expect((await run(source, { include: false })).errors).toBeUndefined();
    expect(findMany.mock.calls[0][0].entities.some(entry => entry.field === 'description')).toBe(false);
    rows.find(row => row.id === 'p0:description')!.value = 'Updated English body';
    const result = await run(source, { include: true });
    expect(result.errors).toBeUndefined();
    expect((result.data?.recentProducts as Array<unknown>)[0]).toEqual({
      id: 'p0',
      text: 'Updated English body',
    });
    expect(findMany).toHaveBeenCalledTimes(2);
  });

  it('한국어와 번역 조회 실패 및 상세 본문의 기존 fallback을 유지한다', async () => {
    const { run, products, findMany, hash } = fixture();
    const korean = await run('{ rankedProducts(first: 24, locale: "ko") { name description } }');
    expect(korean.errors).toBeUndefined();
    expect(korean.data?.rankedProducts).toEqual(products.map(({ name, description }) => ({ name, description })));
    expect(findMany).not.toHaveBeenCalled();
    expect(hash).not.toHaveBeenCalled();
    const detail = await run('{ productBySlug(slug: "product-0", locale: "en") { description } }');
    expect(detail.errors).toBeUndefined();
    expect(detail.data?.productBySlug).toEqual({
      description: 'English description 0',
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    findMany.mockRejectedValueOnce(new Error('translation unavailable'));
    const failed = await run('{ recentProducts(first: 24, locale: "en") { name description } }');
    expect(failed.errors).toBeUndefined();
    expect(failed.data?.recentProducts).toEqual(products.map(({ name, description }) => ({ name, description })));
    expect(log).toHaveBeenCalled();
  });
});
