import 'reflect-metadata';
import { PostgresqlProductRepository, PostgresqlProductScreenshotRepository } from '@darun/products-datasource';
import { GetCategories, GetPublishedProduct, EditProduct } from '@darun/products-domain';
import { ProductQueryResolver } from '@darun/products-feature/server';
import { PostgresqlSearchSynonymDictionaryRepository } from '@darun/search-datasource';
import { SearchableProduct, SearchProduct } from '@darun/search-domain';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { PostgresqlVoteRepository } from '@darun/voting-datasource';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import mongoose, { mongo } from 'mongoose';
import postgres from 'postgres';
import { Container } from 'typedi';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { categories } from '../../../libs/products/datasource/src/entities/CategorySchema';
import { productContentHistory } from '../../../libs/products/datasource/src/entities/ProductContentHistorySchema';
import { productContentSyncIntents } from '../../../libs/products/datasource/src/entities/ProductContentSyncIntentSchema';
import { products } from '../../../libs/products/datasource/src/entities/ProductSchema';
import { productScreenshots } from '../../../libs/products/datasource/src/entities/ProductScreenshotsSchema';
import { PostgresqlCategoryRepository } from '../../../libs/products/datasource/src/repositories/PostgresqlCategoryRepository';
import { ProductContentSyncRegistrarToken } from '../../../libs/products/datasource/src/repositories/productContentSync';
import { ProductContentSyncQueueService } from '../../../libs/products/service/src/ProductContentSyncQueueService';
import { SearchableProductModel } from '../../../libs/search/datasource/src/entities/SearchableProductSchema';
import { MongodbSearchableProductRepository } from '../../../libs/search/datasource/src/repositories/MongodbSearchableProductRepository';
import { PostgresqlProductContentSync, registerProductContentSync } from '../src/adapters/PostgresqlProductContentSync';
import { AdminSearchSynonymsResolver } from '../src/app/graphql/AdminSearchSynonyms.resolver';

const databaseUrl = process.env['CATEGORY_SEARCH_TEST_DATABASE_URL'];
const mongodbUrl = process.env['CATEGORY_SEARCH_TEST_MONGODB_URI'];
const searchIndexName = 'searchable_products_index';
const searchIndexMappings = {
  dynamic: false,
  fields: {
    name: { type: 'string' },
    description: { type: 'string' },
    summary: { type: 'string' },
    previousNames: { type: 'string' },
    tags: { type: 'string' },
    category: { type: 'string' },
    categoryText: { type: 'string' },
  },
};
const legacySearchIndexMappings = {
  dynamic: false,
  fields: Object.fromEntries(Object.entries(searchIndexMappings.fields).filter(([field]) => field !== 'previousNames')),
};

type SearchIndexState = {
  status?: string;
  queryable?: boolean;
  latestDefinition?: { mappings?: { dynamic?: boolean | string; fields?: Record<string, unknown> } };
};

function includesEverySearchField(index: SearchIndexState | undefined) {
  const mappings = index?.latestDefinition?.mappings;
  if (!mappings) return false;
  if (mappings.dynamic === true || mappings.dynamic === 'true') return true;
  return Object.keys(searchIndexMappings.fields).every(field => mappings.fields?.[field]);
}

async function readSearchIndex() {
  const [index] = await SearchableProductModel.collection.listSearchIndexes(searchIndexName).toArray();
  return index as SearchIndexState | undefined;
}

describe.skipIf(!databaseUrl || !mongodbUrl)('카테고리 검색의 실제 PostgreSQL → MongoDB Search 계약', () => {
  let connection: ReturnType<typeof postgres>;
  let db: ReturnType<typeof drizzle>;
  let search: MongodbSearchableProductRepository;
  let sync: PostgresqlProductContentSync;
  let dictionary: PostgresqlSearchSynonymDictionaryRepository;
  let searchUseCase: SearchProduct;
  let productResolver: ProductQueryResolver;
  let server: ReturnType<typeof createServer>;

  function createProductResolver(repository: PostgresqlProductRepository) {
    const unused = undefined!;
    const resolver = new ProductQueryResolver(
      unused,
      unused,
      unused,
      unused,
      new GetPublishedProduct(repository),
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      searchUseCase,
      unused,
      unused,
      unused,
      unused,
      unused,
      repository
    );
    return Object.assign(resolver, { getCategoriesUseCase: new GetCategories(new PostgresqlCategoryRepository(db)) });
  }

  beforeAll(async () => {
    for (const [value, protocol] of [
      [databaseUrl!, 'postgresql:'],
      [mongodbUrl!, 'mongodb:'],
    ]) {
      const url = new URL(value!);
      if (
        url.protocol !== protocol ||
        !['127.0.0.1', 'localhost'].includes(url.hostname) ||
        url.pathname !== '/darun_category_search' ||
        [...url.searchParams.keys()].some(key => key !== 'directConnection')
      )
        throw new Error('Requires dedicated local darun_category_search databases');
    }
    connection = postgres(databaseUrl!, { prepare: false });
    db = drizzle(connection);
    await migrate(db, {
      migrationsFolder: resolve(process.cwd(), 'scripts/migrations'),
    });
    await mongoose.connect(mongodbUrl!);
    await SearchableProductModel.init();
    const existingIndex = await readSearchIndex();
    if (!existingIndex) {
      await SearchableProductModel.collection.createSearchIndex({
        name: searchIndexName,
        definition: { mappings: searchIndexMappings },
      });
    } else if (!includesEverySearchField(existingIndex)) {
      await SearchableProductModel.collection.updateSearchIndex(searchIndexName, {
        mappings: searchIndexMappings,
      });
    }
    await vi.waitFor(
      async () => {
        const index = await readSearchIndex();
        expect(index?.status).toBe('READY');
        expect(index?.queryable).toBe(true);
        expect(includesEverySearchField(index)).toBe(true);
      },
      { timeout: 120_000 }
    );
    search = new MongodbSearchableProductRepository(async () => {});
    dictionary = new PostgresqlSearchSynonymDictionaryRepository(db);
    searchUseCase = new SearchProduct(search, new PostgresqlVoteRepository(db), dictionary);
    const published = new GetPublishedProduct(new PostgresqlProductRepository(db));
    const adminResolver = new AdminSearchSynonymsResolver(dictionary, searchUseCase, published);
    server = createServer({
      options: {
        resolvers: [AdminSearchSynonymsResolver, ProductQueryResolver],
        authChecker: createAuthChecker(),
        container: { get: resolver => (resolver === AdminSearchSynonymsResolver ? adminResolver : productResolver) },
      },
      config: { playground: false },
    });
    await server.start();
    sync = new PostgresqlProductContentSync(db as never, search, new ProductContentSyncQueueService());
    Container.set(ProductContentSyncRegistrarToken, {
      register: registerProductContentSync,
    });
  }, 150_000);

  afterAll(async () => {
    await server?.stop();
    Container.reset();
    await mongoose.disconnect();
    await connection?.end({ timeout: 5 });
  });

  it('Visual 자동완성은 앞선 검색 후보가 모두 부적격이어도 오타로 화면이 있는 공개 앱을 찾는다', async () => {
    const suffix = randomUUID().slice(0, 8);
    const nearMatch = `Zelphanote${suffix}`;
    const typo = `Zelphantoe${suffix}`;
    const eligibleSlug = `visual-suggest-${suffix}`;
    const draftSlug = `visual-draft-${suffix}`;
    const publishedAt = new Date();
    const rows = await db
      .insert(products)
      .values([
        {
          slug: eligibleSlug,
          name: nearMatch,
          publishedAt,
          summary: '',
          logoUrl: '',
        },
        {
          slug: draftSlug,
          name: typo,
          publishedAt: null,
          summary: '',
          logoUrl: '',
        },
        { slug: `visual-same-name-${suffix}`, name: nearMatch, publishedAt, summary: '', logoUrl: '' },
        ...Array.from({ length: 35 }, (_, index) => ({
          slug: `visual-screenless-${index}-${suffix}`,
          name: typo,
          publishedAt,
          summary: '',
          logoUrl: '',
        })),
      ])
      .returning();
    const [eligible, draft] = rows;
    await db.insert(productScreenshots).values(
      [eligible, draft].map(({ id }) => ({
        productId: id,
        imageUrl: 'fixture.png',
        imageAlt: '합성 화면',
      }))
    );
    await SearchableProductModel.collection.insertMany(
      rows.map(({ id, slug, name }) => ({
        productId: id,
        slug,
        name,
        summary: '',
        tags: [],
        category: '',
        categoryText: [],
        votes: 0,
      }))
    );

    // Require the eligible app to be behind the ordinary search's candidate limit.
    const ranked = await vi.waitFor(
      async () => {
        const ids = (await search.searchProduct(typo, undefined, 100)).map(result => result.id);
        expect(ids).toHaveLength(rows.length);
        return ids;
      },
      { timeout: 60_000, interval: 250 }
    );
    expect(ranked.indexOf(eligible.id)).toBeGreaterThanOrEqual(32);
    expect((await new PostgresqlProductRepository(db).findVisualApps({ query: typo, limit: 8 })).products).toEqual([]);
    const eligibilityQueries: string[] = [];
    const repository = new PostgresqlProductRepository(
      drizzle(connection, {
        logger: {
          logQuery: query => {
            if (query.includes('product_screenshots')) eligibilityQueries.push(query);
          },
        },
      })
    );
    productResolver = createProductResolver(repository);
    const response = await server.executeOperation({
      query: `query($query: String!, $slug: String!) {
          visualAppSuggestions(query: $query, first: 8) { id name slug }
          productBySlug(slug: $slug) { slug }
        }`,
      variables: { query: typo, slug: rows[2].slug },
    });
    expect(response.body.kind).toBe('single');
    if (response.body.kind !== 'single') throw new Error('Expected one GraphQL result');
    const { data, errors } = response.body.singleResult;
    expect(errors).toBeUndefined();
    expect(data).toEqual({
      visualAppSuggestions: [{ id: eligible.id, name: nearMatch, slug: eligibleSlug }],
      productBySlug: { slug: rows[2].slug },
    });
    expect(eligibilityQueries).toHaveLength(2);
  }, 90_000);

  it('미리보기와 공개 검색은 실제 검색을 사용하고 저장한 사전만 공개 검색에 반영한다', async () => {
    const suffix = randomUUID().slice(0, 8);
    const term = `quantumzebra${suffix}`;
    const synonym = '푸른해안절벽';
    const broadQuery = `wildclover${suffix}`;
    const seed = await dictionary.read();
    expect(seed.groups.map(group => group.terms)).toEqual([
      ['노트북', 'laptop', '랩톱'],
      ['마우스', 'mouse', '포인팅 디바이스'],
      ['키보드', 'keyboard', '자판'],
      ['모니터', 'monitor', 'display', '디스플레이'],
    ]);
    expect(await dictionary.readActive()).toEqual({
      revision: seed.revision,
      terms: seed.groups.map(group => group.terms),
    });

    const fixture = (id: string, name: string, summary = '', published = true) => ({
      slug: `synonyms-${suffix}-${id}`,
      name,
      summary,
      publishedAt: published ? new Date() : null,
      logoUrl: '',
    });
    const rows = await db
      .insert(products)
      .values([
        fixture('primary', term),
        fixture('secondary', '합성 상품', term),
        fixture('hidden', term, '', false),
        ...Array.from({ length: 22 }, (_, index) => fixture(`broad-${index}`, `${broadQuery} ${index}`)),
      ])
      .returning();
    const [primary, secondary, hidden] = rows;
    const ids = rows.map(row => row.id);
    const hits = [{ slug: primary.slug }, { slug: secondary.slug }];

    async function execute(query: string, variables: Record<string, unknown> = {}, admin = true) {
      const response = await server.executeOperation(
        { query, variables },
        {
          contextValue: {
            getRoles: async () => (admin ? [AuthRole.Admin] : []),
            getUserIdOrThrow: async () => 'search-synonym-fixture',
          },
        }
      );
      if (response.body.kind !== 'single') throw new Error('Expected one GraphQL result');
      return response.body.singleResult;
    }
    const publicSearch = `query($query: String!) { searchProducts(query: $query) { slug } }`;
    const preview = `query($draft: SaveAdminSearchSynonymGroupInput!, $terms: [String!]!) {
      adminSearchSynonymPreview(draft: $draft, queries: $terms) {
        baseRevision comparisons { query current { expandedQuery products { slug } } proposed { expandedQuery products { slug } } }
      }
    }`;
    const save = `mutation($draft: SaveAdminSearchSynonymGroupInput!) {
      saveAdminSearchSynonymGroup(draft: $draft) { revision groups { id version terms } }
    }`;
    const remove = `mutation($id: ID!, $version: Int!) {
      deleteAdminSearchSynonymGroup(id: $id, expectedVersion: $version) { revision }
    }`;
    const restore = `mutation($id: ID!, $version: Int!) {
      restoreAdminSearchSynonymGroup(id: $id, expectedVersion: $version) { revision }
    }`;
    const draft = { terms: [term, synonym] };
    const previewVariables = { draft, terms: [synonym, term, broadQuery, term, synonym] };
    productResolver = createProductResolver(new PostgresqlProductRepository(db));

    try {
      await SearchableProductModel.collection.insertMany(
        rows.map(({ id, slug, name, summary }) => ({
          productId: id,
          slug,
          name,
          summary,
          sourceRevision: mongo.Long.fromNumber(0),
          tags: [],
          category: '',
          votes: 0,
        }))
      );
      await vi.waitFor(
        async () => {
          expect((await search.searchProduct(term)).map(candidate => candidate.id)).toEqual(
            expect.arrayContaining([primary.id, secondary.id, hidden.id])
          );
          expect(await search.searchProduct(broadQuery, undefined, 30)).toHaveLength(22);
        },
        { timeout: 60_000, interval: 250 }
      );

      for (const [operation, variables] of [
        [preview, previewVariables],
        [save, { draft }],
        [remove, { id: seed.groups[0].id, version: seed.groups[0].version }],
        [restore, { id: seed.groups[0].id, version: seed.groups[0].version }],
      ] as const) {
        expect((await execute(operation, variables, false)).errors?.[0].extensions?.code).toBe('UNAUTHORIZED');
      }
      const readPublic = (query: string) => execute(publicSearch, { query }, false);
      expect(await readPublic(synonym)).toMatchObject({ data: { searchProducts: [] } });

      const compared = await execute(preview, previewVariables);
      expect(compared.errors).toBeUndefined();
      expect(compared.data?.adminSearchSynonymPreview).toMatchObject({
        baseRevision: seed.revision,
        comparisons: [
          {
            query: synonym,
            current: { expandedQuery: synonym, products: [] },
            proposed: { expandedQuery: `${synonym} ${term}`, products: hits },
          },
          {
            query: term,
            current: { expandedQuery: term, products: hits },
            proposed: { expandedQuery: `${term} ${synonym}`, products: hits },
          },
          { query: broadQuery },
          { query: term },
          { query: synonym },
        ],
      });
      const broadResults = (await readPublic(broadQuery)).data?.searchProducts;
      expect(broadResults).toHaveLength(20);
      expect(compared.data?.adminSearchSynonymPreview).toMatchObject({
        comparisons: [
          { query: synonym },
          { query: term },
          { query: broadQuery, current: { products: broadResults }, proposed: { products: broadResults } },
          { query: term },
          { query: synonym },
        ],
      });
      const tooMany = await execute(preview, { ...previewVariables, terms: [...previewVariables.terms, term] });
      expect(tooMany.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
      expect(await dictionary.read()).toEqual(seed);
      expect(await readPublic(synonym)).toMatchObject({ data: { searchProducts: [] } });

      const outcomes = await Promise.all([execute(save, { draft }), execute(save, { draft })]);
      expect(outcomes.filter(outcome => !outcome.errors)).toHaveLength(1);
      expect(outcomes.find(outcome => outcome.errors)?.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
      const saved = await dictionary.read();
      expect(saved.revision).toBe(seed.revision + 1);
      const group = saved.groups.find(group => group.terms.includes(synonym))!;
      expect(await readPublic(synonym)).toMatchObject({ data: { searchProducts: hits } });
      const synonymEvidence = await execute(
        `query ($query: String!) {
          productSearchResults(query: $query) {
            product { slug }
            match { field excerpt }
          }
        }`,
        { query: synonym },
        false
      );
      expect(synonymEvidence.errors).toBeUndefined();
      expect(synonymEvidence.data?.productSearchResults).toEqual([
        { product: { slug: primary.slug }, match: { field: 'NAME', excerpt: term } },
        { product: { slug: secondary.slug }, match: { field: 'SUMMARY', excerpt: term } },
      ]);

      const overlap = await execute(save, { draft: { terms: ['new alias', `  ${term.toUpperCase()}  `] } });
      expect(overlap.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
      expect(await dictionary.read()).toEqual(saved);
      const edit = { id: group.id, expectedVersion: group.version, terms: [term, 'different alias'] };
      expect((await execute(save, { draft: edit })).errors).toBeUndefined();
      const edited = await dictionary.read();
      expect((await execute(save, { draft: edit })).errors?.[0].extensions?.code).toBe('CONFLICT');
      expect(await dictionary.read()).toEqual(edited);
      expect(await readPublic(synonym)).toMatchObject({ data: { searchProducts: [] } });
      expect((await execute(restore, { id: group.id, version: group.version + 1 })).errors).toBeUndefined();
      expect(await readPublic(synonym)).toMatchObject({ data: { searchProducts: hits } });

      const full = await dictionary.update(current => ({
        revision: current.revision,
        groups: [
          ...current.groups,
          ...Array.from({ length: 200 - current.groups.length }, (_, index) => ({
            id: `capacity-${index}`,
            version: current.revision,
            terms: [`capacity-${index}`, `별칭-${index}`],
            previousTerms: null,
          })),
        ],
      }));
      expect(
        (await execute(save, { draft: { terms: ['would exceed', '새 그룹'] } })).errors?.[0].extensions?.code
      ).toBe('BAD_USER_INPUT');
      expect(await dictionary.read()).toEqual(full);

      await connection`alter table search_synonym_dictionary rename to unavailable_test_dictionary`;
      try {
        for (const response of [await readPublic(term), await execute(preview, previewVariables)]) {
          expect(response.errors?.[0].extensions?.code).toBe('INTERNAL_SERVER_ERROR');
          expect(response.data).toBeNull();
        }
      } finally {
        await connection`alter table unavailable_test_dictionary rename to search_synonym_dictionary`;
      }
    } finally {
      await dictionary.update(() => seed);
      await SearchableProductModel.collection.deleteMany({ productId: { $in: ids } });
      await db.delete(products).where(inArray(products.id, ids));
    }
  }, 90_000);

  it('공개 검색 근거와 대표 화면을 추가해도 순위와 공개 범위는 같고 오래된 근거는 숨긴다', async () => {
    const suffix = randomUUID().slice(0, 8);
    const term = `paperwalrus${suffix}`;
    const description = `A place for ${term} and paper archives. ${'A separate sentence. '.repeat(50)}`;
    const fixture = (key: string, publicAt: Date | null = new Date()) => ({
      slug: `search-match-${key}-${suffix}`,
      name: `Sample ${key}`,
      summary: '',
      logoUrl: '',
      publishedAt: publicAt,
    });
    const [category] = await db
      .insert(categories)
      .values({
        slug: `search-match-${suffix}`,
        labelKo: '검색 근거 카테고리',
        labelEn: `A category for ${term}`,
      })
      .returning();
    const rows = await db
      .insert(products)
      .values([
        { ...fixture('description'), description },
        { ...fixture('category'), categoryIds: [category.id] },
        fixture('internal'),
        fixture('draft', null),
      ])
      .returning();
    const [described, categorized, internal, draft] = rows;
    const ids = rows.map(row => row.id);
    try {
      const [firstScreen, originalCover] = await db
        .insert(productScreenshots)
        .values([
          { productId: described.id, priority: 10, imageUrl: 'first.png', imageAlt: 'First screen' },
          { productId: described.id, priority: 20, imageUrl: 'cover.png', imageAlt: 'Editor’s cover' },
          { productId: draft.id, priority: 30, imageUrl: 'private.png', imageAlt: 'Private screen' },
          { productId: internal.id, imageUrl: 'unselected.png', imageAlt: 'Uploaded without selection' },
        ])
        .returning({ id: productScreenshots.id });
      await Promise.all(
        rows.map(row =>
          search.index(
            row.id,
            new SearchableProduct({
              ...row,
              description: row.description ?? undefined,
              publishedAt: row.publishedAt ?? undefined,
              sourceRevision: '0',
              categoryText: row.id === categorized.id ? [category.labelEn, category.labelKo, category.slug] : [],
              category: row.id === internal.id ? term : '',
              tags: row.id === draft.id ? [term] : [],
            })
          )
        )
      );
      await vi.waitFor(
        async () => {
          expect((await search.searchProduct(term)).map(row => row.id)).toEqual(expect.arrayContaining(ids));
        },
        { timeout: 60_000, interval: 250 }
      );
      productResolver = createProductResolver(new PostgresqlProductRepository(db));
      const execute = async (query: string) => {
        const response = await server.executeOperation({ query, variables: { term } });
        if (response.body.kind !== 'single') throw new Error('Expected one GraphQL result');
        expect(response.body.singleResult.errors).toBeUndefined();
        return response.body.singleResult.data;
      };
      const evidenceQuery = `query ($term: String!) {
        productSearchResults(query: $term) {
          match { field excerpt }
          product { slug }
          coverScreenshot { imageUrl imageAlt }
        }
      }`;
      const legacy = (
        await execute(`query ($term: String!) {
        searchProducts(query: $term) { slug coverScreenshot { imageUrl } }
      }`)
      )?.searchProducts as Array<{ slug: string; coverScreenshot: { imageUrl: string } | null }>;
      expect(legacy.map(row => row.slug)).toEqual(
        expect.arrayContaining([described.slug, categorized.slug, internal.slug])
      );
      expect(legacy).toHaveLength(3);
      expect(legacy.find(row => row.slug === internal.slug)?.coverScreenshot).toEqual({ imageUrl: 'unselected.png' });
      const evidence = (await execute(evidenceQuery))?.productSearchResults as Array<{
        product: { slug: string };
        coverScreenshot: { imageUrl: string; imageAlt: string } | null;
        match: { field: string; excerpt: string } | null;
      }>;
      expect(evidence.map(row => row.product.slug)).toEqual(legacy.map(row => row.slug));
      const bySlug = new Map(evidence.map(row => [row.product.slug, row]));
      expect(bySlug.get(described.slug)).toEqual({
        product: { slug: described.slug },
        coverScreenshot: { imageUrl: 'cover.png', imageAlt: 'Editor’s cover' },
        match: { field: 'DESCRIPTION', excerpt: expect.stringContaining(term) },
      });
      expect(bySlug.get(described.slug)!.match!.excerpt.length).toBeLessThanOrEqual(120);
      expect(bySlug.get(categorized.slug)).toEqual({
        product: { slug: categorized.slug },
        coverScreenshot: null,
        match: { field: 'CATEGORY', excerpt: `A category for ${term}` },
      });
      expect(bySlug.get(internal.slug)).toEqual({
        product: { slug: internal.slug },
        coverScreenshot: null,
        match: null,
      });

      await new PostgresqlProductScreenshotRepository(db).reorder(
        described.id,
        [firstScreen.id, originalCover.id],
        [originalCover.id, firstScreen.id],
        originalCover.id
      );
      const reordered = (await execute(evidenceQuery))?.productSearchResults as typeof evidence;
      expect(reordered.find(row => row.product.slug === described.slug)).toEqual({
        product: { slug: described.slug },
        coverScreenshot: { imageUrl: 'first.png', imageAlt: 'First screen' },
        match: bySlug.get(described.slug)?.match,
      });

      await connection`alter table categories rename to unavailable_test_categories`;
      try {
        const degraded = (await execute(evidenceQuery))?.productSearchResults as typeof evidence;
        expect(degraded).toEqual(
          reordered.map(hit => (hit.product.slug === categorized.slug ? { ...hit, match: null } : hit))
        );
      } finally {
        await connection`alter table unavailable_test_categories rename to categories`;
      }

      await connection`alter table product_screenshots rename to unavailable_test_screenshots`;
      try {
        const degraded = (await execute(evidenceQuery))?.productSearchResults as typeof evidence;
        expect(degraded).toEqual(reordered.map(hit => ({ ...hit, coverScreenshot: null })));
      } finally {
        await connection`alter table unavailable_test_screenshots rename to product_screenshots`;
      }

      await db
        .update(products)
        .set({ contentRevision: BigInt(1), description: 'New text' })
        .where(eq(products.id, described.id));
      await db
        .update(categories)
        .set({ labelEn: `A category for ${term}workflows` })
        .where(eq(categories.id, category.id));
      const changed = (await execute(evidenceQuery))?.productSearchResults as typeof evidence;
      expect(changed.find(row => row.product.slug === described.slug)?.match).toBeNull();
      expect(changed.find(row => row.product.slug === categorized.slug)?.match).toBeNull();
    } finally {
      await SearchableProductModel.collection.deleteMany({ productId: { $in: ids } });
      await db.delete(products).where(inArray(products.id, ids));
      await db.delete(categories).where(eq(categories.id, category.id));
    }
  }, 90_000);

  it('두 번째 카테고리의 한영 이름·slug로 검색하고 rename 뒤 새 revision의 이름만 저장한다', async () => {
    const suffix = randomUUID().slice(0, 8);
    const rows = await db
      .insert(categories)
      .values([
        {
          slug: `drawing-${suffix}`,
          labelKo: '일러스트',
          labelEn: 'Illustration',
        },
        {
          slug: `workflow-${suffix}`,
          labelKo: '업무자동화',
          labelEn: 'Orchestration',
        },
      ])
      .returning();
    const [product] = await db
      .insert(products)
      .values({
        slug: `neutral-${suffix}`,
        name: 'Neutral app',
        summary: 'A plain summary',
        description: 'Unrelated body',
        logoUrl: 'fixture',
        publishedAt: new Date(),
        categoryIds: [rows[0]!.id, rows[1]!.id],
      })
      .returning();
    const request = await sync.requestSearch(product!.slug);
    await sync.executeSearch(request.intentId);
    expect(await sync.status(request.intentId)).toMatchObject({
      status: 'completed',
    });
    const stored = await SearchableProductModel.collection.findOne({
      productId: product!.id,
    });
    expect(stored?.categoryText).toEqual(
      expect.arrayContaining(['일러스트', 'Illustration', rows[0]!.slug, '업무자동화', 'Orchestration', rows[1]!.slug])
    );
    for (const query of ['일러스트', 'Illustration', '업무자동화', 'Orchestration', rows[1]!.slug]) {
      await expect
        .poll(async () => (await search.searchProduct(query)).map(row => row.id), {
          timeout: 60_000,
        })
        .toContain(product!.id);
    }
    await new PostgresqlCategoryRepository(db as never).updateById(rows[1]!.id, value => {
      value.update({ labelKo: '협업관리', labelEn: 'Collaboration' });
      return value;
    });
    const [next] = await db
      .select()
      .from(productContentSyncIntents)
      .where(
        and(
          eq(productContentSyncIntents.productId, product!.id),
          eq(productContentSyncIntents.kind, 'search'),
          eq(productContentSyncIntents.sourceRevision, 1n)
        )
      );
    expect(next).toBeDefined();
    await sync.executeSearch(next!.id);
    const renamed = await SearchableProductModel.collection.findOne({
      productId: product!.id,
    });
    expect(renamed?.categoryText).toEqual(expect.arrayContaining(['협업관리', 'Collaboration', rows[1]!.slug]));
    expect(renamed?.categoryText).not.toEqual(expect.arrayContaining(['업무자동화']));
    expect(renamed?.categoryText).not.toEqual(expect.arrayContaining(['Orchestration']));
    expect(renamed?.sourceRevision.toString()).toBe('1');
    await expect
      .poll(async () => (await search.searchProduct('Collaboration')).map(row => row.id), {
        timeout: 60_000,
      })
      .toContain(product!.id);
    await expect
      .poll(async () => (await search.searchProduct('Orchestration')).map(row => row.id), {
        timeout: 60_000,
      })
      .not.toContain(product!.id);
  }, 150_000);

  it('같은 revision의 구형 문서를 명시적으로 재색인하고 중복·오래된 쓰기는 새 텍스트를 덮지 않는다', async () => {
    const id = randomUUID();
    await SearchableProductModel.collection.insertOne({
      productId: id,
      name: 'Legacy',
      votes: 19,
      sourceRevision: mongo.Long.fromString('7'),
      category: 'old-id',
    });
    const payload = (sourceRevision: string, categoryText: string[]) =>
      new SearchableProduct({
        id,
        slug: id,
        name: 'Legacy',
        summary: 'Summary',
        sourceRevision,
        categoryText,
      });
    expect(await search.index(id, payload('7', ['기획', 'Planning']))).toBe(true);
    expect(await SearchableProductModel.collection.findOne({ productId: id })).toMatchObject({
      categoryText: ['기획', 'Planning'],
      votes: 19,
      category: 'old-id',
    });
    await search.index(id, payload('7', ['Duplicate']));
    await search.index(id, payload('6', ['Stale']));
    expect((await SearchableProductModel.collection.findOne({ productId: id }))?.categoryText).toEqual([
      '기획',
      'Planning',
    ]);
    await search.index(id, payload('8', []));
    expect((await SearchableProductModel.collection.findOne({ productId: id }))?.categoryText).toEqual([]);
    // An older deployed writer advances sourceRevision but preserves unknown fields.
    await SearchableProductModel.collection.updateOne(
      { productId: id },
      {
        $set: { sourceRevision: mongo.Long.fromString('9') },
      }
    );
    await search.index(id, payload('9', ['복원', 'Recovery']));
    const restored = await SearchableProductModel.collection.findOne({
      productId: id,
    });
    expect(restored?.categoryText).toEqual(['복원', 'Recovery']);
    expect(restored?.categoryTextRevision.toString()).toBe('9');
  });

  it('발행된 상품의 이전 이름을 저장하면 그 이름으로 찾고, 지우면 현재 이름으로만 찾는다', async () => {
    const suffix = randomUUID().slice(0, 8);
    const currentTerm = `renamednow${suffix}`;
    const aliasTerm = `renamedbefore${suffix}`;
    const [renamed, bystander] = await db
      .insert(products)
      .values([
        {
          slug: `renamed-${suffix}`,
          name: `Now ${currentTerm}`,
          summary: '',
          logoUrl: '',
          publishedAt: new Date(),
        },
        {
          slug: `renamed-bystander-${suffix}`,
          name: `Bystander ${aliasTerm}`,
          summary: '',
          logoUrl: '',
          publishedAt: new Date(),
        },
      ])
      .returning();
    const ids = [renamed.id, bystander.id];
    const repository = new PostgresqlProductRepository(db);
    productResolver = createProductResolver(repository);
    const bystanderIntent = await sync.requestSearch(bystander.slug);
    await sync.executeSearch(bystanderIntent.intentId);
    const execute = async (term: string) => {
      const response = await server.executeOperation({
        query: `query($term: String!) {
          productSearchResults(query: $term) { product { slug } match { field excerpt } }
        }`,
        variables: { term },
      });
      if (response.body.kind !== 'single') throw new Error('Expected one GraphQL result');
      expect(response.body.singleResult.errors).toBeUndefined();
      return response.body.singleResult.data?.productSearchResults as Array<{
        product: { slug: string };
        match: { field: string; excerpt: string } | null;
      }>;
    };
    const pendingSearchIntent = async () => {
      const [intent] = await db
        .select()
        .from(productContentSyncIntents)
        .where(and(eq(productContentSyncIntents.productId, renamed.id), eq(productContentSyncIntents.kind, 'search')))
        .orderBy(desc(productContentSyncIntents.updatedAt))
        .limit(1);
      if (!intent) throw new Error('Expected a search sync intent');
      return intent;
    };

    try {
      await new EditProduct(repository).execute({ id: renamed.id, previousNames: [` ${aliasTerm} `] });
      const [aliasedProduct] = await db.select().from(products).where(eq(products.id, renamed.id));
      expect(aliasedProduct).toMatchObject({ previousNames: [aliasTerm], contentRevision: 1n });
      expect(
        await db
          .select()
          .from(productContentSyncIntents)
          .where(
            and(eq(productContentSyncIntents.productId, renamed.id), eq(productContentSyncIntents.kind, 'translation'))
          )
      ).toHaveLength(0);
      expect(
        await db.select().from(productContentHistory).where(eq(productContentHistory.productId, renamed.id))
      ).toHaveLength(0);
      await sync.executeSearch((await pendingSearchIntent()).id);
      await vi.waitFor(
        async () => {
          expect((await search.searchProduct(aliasTerm)).map(row => row.id)).toEqual(
            expect.arrayContaining([renamed.id, bystander.id])
          );
        },
        { timeout: 60_000, interval: 250 }
      );

      const aliased = await execute(aliasTerm);
      expect(aliased.map(row => row.product.slug).sort()).toEqual([renamed.slug, bystander.slug].sort());
      expect(new Set(aliased.map(row => row.product.slug)).size).toBe(2);
      expect(aliased.find(row => row.product.slug === renamed.slug)?.match).toEqual({
        field: 'PREVIOUS_NAME',
        excerpt: aliasTerm,
      });
      expect(aliased.find(row => row.product.slug === bystander.slug)?.match?.field).toBe('NAME');

      await new EditProduct(repository).execute({ id: renamed.id, previousNames: [] });
      const [clearedProduct] = await db.select().from(products).where(eq(products.id, renamed.id));
      expect(clearedProduct).toMatchObject({ previousNames: [], contentRevision: 2n });
      await sync.executeSearch((await pendingSearchIntent()).id);
      await vi.waitFor(
        async () => {
          expect((await search.searchProduct(aliasTerm)).map(row => row.id)).not.toContain(renamed.id);
          expect((await execute(aliasTerm)).map(row => row.product.slug)).toEqual([bystander.slug]);
        },
        { timeout: 60_000, interval: 250 }
      );

      await vi.waitFor(
        async () => {
          expect((await execute(currentTerm)).find(row => row.product.slug === renamed.slug)?.match).toEqual({
            field: 'NAME',
            excerpt: `Now ${currentTerm}`,
          });
        },
        { timeout: 60_000, interval: 250 }
      );
    } finally {
      await SearchableProductModel.collection.deleteMany({ productId: { $in: ids } });
      await db.delete(productContentSyncIntents).where(inArray(productContentSyncIntents.productId, ids));
      await db.delete(products).where(inArray(products.id, ids));
    }
  }, 90_000);

  it('이전 이름 필드가 없는 기존 인덱스에서도 현재 이름 검색과 근거를 유지한다', async () => {
    const suffix = randomUUID().slice(0, 8);
    const currentTerm = `legacynow${suffix}`;
    const aliasTerm = `legacybefore${suffix}`;
    const productId = randomUUID();
    await SearchableProductModel.collection.insertOne({
      productId,
      slug: `legacy-index-${suffix}`,
      name: `Now ${currentTerm}`,
      summary: '',
      previousNames: [aliasTerm],
      tags: [],
      category: '',
      categoryText: [],
      votes: 0,
    });
    const legacySearch = new MongodbSearchableProductRepository(async () => {});
    try {
      await SearchableProductModel.collection.updateSearchIndex(searchIndexName, {
        mappings: legacySearchIndexMappings,
      });
      await vi.waitFor(
        async () => {
          const index = await readSearchIndex();
          expect(index?.status).toBe('READY');
          expect(index?.queryable).toBe(true);
          expect(index?.latestDefinition?.mappings?.fields?.['previousNames']).toBeUndefined();
        },
        { timeout: 120_000 }
      );

      await vi.waitFor(
        async () => {
          const [found] = await legacySearch.searchProduct(currentTerm, undefined, undefined, undefined, true);
          expect(found).toMatchObject({ id: productId, searchMatch: { field: 'NAME' } });
        },
        { timeout: 60_000, interval: 500 }
      );
      expect(await legacySearch.searchProduct(aliasTerm, undefined, undefined, undefined, true)).toEqual([]);
    } finally {
      await SearchableProductModel.collection.deleteMany({ productId });
      await SearchableProductModel.collection.updateSearchIndex(searchIndexName, {
        mappings: searchIndexMappings,
      });
      await vi.waitFor(
        async () => {
          const index = await readSearchIndex();
          expect(index?.status).toBe('READY');
          expect(index?.queryable).toBe(true);
          expect(includesEverySearchField(index)).toBe(true);
        },
        { timeout: 120_000 }
      );
    }
  }, 300_000);
});
