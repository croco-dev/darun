/// <reference lib="es2024.promise" />
import 'reflect-metadata';
import { PostgresqlProductContentHistory, PostgresqlProductRepository } from '@darun/products-datasource';
import { EditProduct, type GetProduct, GetPublishedProduct } from '@darun/products-domain';
import { ProductQueryResolver } from '@darun/products-feature/server';
import { DrizzleToken } from '@darun/provider-database';
import {
  PostgresqlTranslationJobRepository,
  PostgresqlTranslationRepository,
  LlmTranslationProvider,
} from '@darun/translation-datasource';
import {
  computeSourceHash,
  TranslationService,
  TranslationProviderToken,
  TranslationJobRepositoryToken,
  TranslationSourceStoreToken,
  type UpsertTranslationParams,
  type TranslationSourceStore,
} from '@darun/translation-domain';
import { TranslationJobService } from '@darun/translation-service';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { JOB_MAX_ATTEMPTS, type LlmClient } from '@darun/utils-llm';
import { and, eq, inArray } from 'drizzle-orm';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres, { type Sql } from 'postgres';
import { Container } from 'typedi';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { setImmediate as yieldImmediate } from 'node:timers/promises';
import { magazines } from '../../../libs/magazines/datasource/src/entities/MagazineSchema';
import { productContentSyncIntents } from '../../../libs/products/datasource/src/entities/ProductContentSyncIntentSchema';
import { productFeatures } from '../../../libs/products/datasource/src/entities/ProductFeaturesSchema';
import { products } from '../../../libs/products/datasource/src/entities/ProductSchema';
import {
  beginProductContentWrite,
  ProductContentSyncRegistrarToken,
} from '../../../libs/products/datasource/src/repositories/productContentSync';
import { lockProductSource } from '../../../libs/products/datasource/src/repositories/productSourceMutex';
import { assertDocumentStructure } from '../../../libs/translation/datasource/src/codecs/htmlPlaceholderCodec';
import { translationJobs } from '../../../libs/translation/datasource/src/entities/TranslationJobSchema';
import { translationOverrides } from '../../../libs/translation/datasource/src/entities/TranslationOverrideSchema';
import { translations } from '../../../libs/translation/datasource/src/entities/TranslationSchema';
import { TranslationQueryResolver } from '../../../libs/translation/feature/src/Translation.query.resolver';
import { TranslationQueueService } from '../../../libs/translation/service/src/TranslationQueueService';
import { registerProductContentSync } from '../src/adapters/PostgresqlProductContentSync';
import { PostgresqlTranslationSourceStore } from '../src/adapters/PostgresqlTranslationSourceStore';
import { AdminProductTranslationsResolver } from '../src/app/graphql/AdminProductTranslations.resolver';

const databaseUrl = process.env['TRANSLATION_TEST_DATABASE_URL'];
const suite = databaseUrl ? describe : describe.skip;
suite('Translation integrity in isolated PostgreSQL', () => {
  let connection: Sql;
  let writer: Sql;
  let db: PostgresJsDatabase;
  let writerDb: PostgresJsDatabase;
  let store: PostgresqlTranslationSourceStore;
  let jobs: PostgresqlTranslationJobRepository;
  let repository: PostgresqlTranslationRepository;
  let productRepository: PostgresqlProductRepository;
  let translationsService: TranslationService;
  let translationResolver: TranslationQueryResolver;
  let server: ReturnType<typeof createServer>;
  const applicationName = `translation-${randomUUID()}`;
  beforeAll(async () => {
    const url = new URL(databaseUrl!);
    if (url.hostname !== '127.0.0.1' || url.pathname !== '/darun_translation_integrity')
      throw new Error('Only isolated local translation database is allowed');
    connection = postgres(databaseUrl!, {
      max: 6,
      prepare: false,
      connection: { application_name: `${applicationName}-reader` },
    });
    writer = postgres(databaseUrl!, { max: 1, prepare: false, connection: { application_name: applicationName } });
    db = drizzle(connection);
    writerDb = drizzle(writer);
    await migrate(db, {
      migrationsFolder: resolve(process.cwd(), 'scripts/migrations'),
    });
    store = new PostgresqlTranslationSourceStore(db as never);
    jobs = new PostgresqlTranslationJobRepository(db as never);
    repository = new PostgresqlTranslationRepository(db as never);
    Container.set(DrizzleToken, db);
    Container.set(TranslationSourceStoreToken, store);
    Container.set(TranslationJobRepositoryToken, jobs);
    Container.set(ProductContentSyncRegistrarToken, { register: registerProductContentSync });
    const adminResolver = new AdminProductTranslationsResolver(store);
    productRepository = new PostgresqlProductRepository(db);
    translationsService = new TranslationService(repository);
    const publicResolver = new ProductQueryResolver(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      new GetPublishedProduct(productRepository),
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      translationsService,
      {} as never,
      productRepository
    );
    translationResolver = new TranslationQueryResolver({} as never, repository, store);
    server = createServer({
      options: {
        resolvers: [AdminProductTranslationsResolver, ProductQueryResolver, TranslationQueryResolver],
        container: {
          get: target => {
            if (target === AdminProductTranslationsResolver) return adminResolver;
            if (target === ProductQueryResolver) return publicResolver;
            return translationResolver;
          },
        },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 20_000);
  afterAll(async () => {
    await server?.stop();
    Container.reset();
    await writer?.end({ timeout: 5 });
    await connection?.end({ timeout: 5 });
  });

  it('같은 생성 시각의 번역 작업도 100건 페이지 경계에서 빠짐없이 같은 순서로 조회한다', async () => {
    const prefix = `list-bounds-${randomUUID()}`;
    const ids = Array.from({ length: 105 }, (_, i) => `${prefix}-${String(i).padStart(3, '0')}`);
    try {
      await db.insert(translationJobs).values(
        ids.map(id => ({
          id,
          entityType: 'Product',
          entityId: 'list-fixture',
          fields: ['summary'],
          status: 'superseded',
          createdAt: new Date('2099-01-01T00:00:00Z'),
        }))
      );
      const first = await jobs.findJobs({ status: 'superseded', limit: 100, offset: 0 });
      const next = await jobs.findJobs({ status: 'superseded', limit: 5, offset: 100 });
      const expected = [...ids].reverse();
      expect(first.map(job => job.id)).toEqual(expected.slice(0, 100));
      expect(next.map(job => job.id)).toEqual(expected.slice(100));
      expect((await jobs.findJobs({ status: 'superseded', limit: 100 })).map(job => job.id)).toEqual(
        expected.slice(0, 100)
      );
      expect(new Set([...first, ...next].map(job => job.id)).size).toBe(105);
    } finally {
      await db.delete(translationJobs).where(inArray(translationJobs.id, ids));
    }
  });

  it('0014 fields 이관은 legacy status/hash/provenance와 기존 영어를 보존한다', async () => {
    const name = `translation_upgrade_${randomUUID().replaceAll('-', '')}`;
    const directory = await mkdtemp(resolve(tmpdir(), 'opencode-translation-migration-'));
    const url = new URL(databaseUrl!);
    url.pathname = `/${name}`;
    let upgrade: Sql | undefined;
    await connection.unsafe(`CREATE DATABASE ${name}`);
    try {
      const folder = resolve(process.cwd(), 'scripts/migrations');
      await cp(folder, directory, { recursive: true });
      const journalPath = resolve(directory, 'meta/_journal.json');
      const journal = JSON.parse(await readFile(journalPath, 'utf8'));
      journal.entries = journal.entries.filter((entry: { idx: number }) => entry.idx < 14);
      await writeFile(journalPath, JSON.stringify(journal));
      upgrade = postgres(url.toString(), { max: 1, prepare: false });
      const upgradeDb = drizzle(upgrade);
      await migrate(upgradeDb, { migrationsFolder: directory });
      await upgrade`INSERT INTO translation_jobs (id,entity_type,entity_id,status,source_hash,model,prompt_version) VALUES ('legacy-job','Product','legacy-product','failed','old-snapshot','old-model','old-version')`;
      await upgrade`INSERT INTO translations (id,entity_type,entity_id,locale,field,value,source_hash,model,prompt_version) VALUES ('legacy-translation','Product','legacy-product','en','name','Human English','old-hash','old-model','old-version')`;
      await migrate(upgradeDb, { migrationsFolder: folder });
      const [job] = await upgradeDb.select().from(translationJobs);
      const [translation] = await upgradeDb.select().from(translations);
      expect(job).toMatchObject({
        fields: null,
        status: 'failed',
        sourceHash: 'old-snapshot',
        model: 'old-model',
        promptVersion: 'old-version',
      });
      expect(translation).toMatchObject({
        value: 'Human English',
        sourceHash: 'old-hash',
        model: 'old-model',
        promptVersion: 'old-version',
      });
    } finally {
      await upgrade?.end({ timeout: 5 });
      await connection.unsafe(`DROP DATABASE ${name}`);
      await rm(directory, { recursive: true, force: true });
    }
  }, 20_000);

  async function seedProduct() {
    const [product] = await db
      .insert(products)
      .values({
        name: '이름',
        summary: '요약',
        description: '<p>설명</p>',
        logoUrl: 'https://example.com/logo.png',
        slug: randomUUID(),
        categoryIds: [],
      })
      .returning();
    const [feature] = await db
      .insert(productFeatures)
      .values({ productId: product!.id, name: '기능', summary: '조건', emoji: '🔎' })
      .returning();
    return { product: product!, feature: feature! };
  }
  it.each([
    [20, 1],
    [65, 2],
  ])(
    '%i개 기능의 freshness는 제한된 SQL로 조회하고 다음 요청에서 최신 번역을 읽는다',
    async (featureCount, queryCount) => {
      const { product, feature } = await seedProduct();
      await db.insert(productFeatures).values(
        Array.from({ length: featureCount - 1 }, (_, index) => ({
          productId: product.id,
          name: `추가 기능 ${index}`,
          summary: `설명 ${index}`,
          emoji: '🔎',
        }))
      );
      const fields = ['name', 'summary', 'description', 'features'];
      const snapshot = await store.read({
        entityType: 'Product',
        entityId: product.id,
        fields,
      });
      expect(snapshot.values).toHaveLength(3 + featureCount * 2);
      await db.insert(translations).values(
        snapshot.values.map(source => ({
          entityType: source.entityType,
          entityId: source.entityId,
          field: source.field,
          locale: 'en',
          value: `English ${source.field}`,
          sourceHash: computeSourceHash(source.value, source.field),
        }))
      );
      const queries: string[] = [];
      const countedDb = drizzle(connection, {
        logger: { logQuery: query => queries.push(query) },
      });
      const countedRepository = new PostgresqlTranslationRepository(countedDb as never);
      const resolver = new TranslationQueryResolver({} as never, countedRepository, store);
      const expected = snapshot.values.map(source => ({
        entityType: source.entityType,
        entityId: source.entityId,
        field: source.field,
        status: 'current',
      }));

      expect(await resolver.translationFreshness('Product', product.id, fields)).toEqual(expected);
      expect(queries).toHaveLength(queryCount);

      await writerDb
        .update(translations)
        .set({ sourceHash: 'outdated' })
        .where(
          and(
            eq(translations.entityType, 'ProductFeature'),
            eq(translations.entityId, feature.id),
            eq(translations.field, 'summary')
          )
        );
      await writerDb
        .delete(translations)
        .where(
          and(
            eq(translations.entityType, 'Product'),
            eq(translations.entityId, product.id),
            eq(translations.field, 'name')
          )
        );
      queries.length = 0;
      expect(await resolver.translationFreshness('Product', product.id, fields)).toEqual(
        expected.map(source => ({
          ...source,
          status:
            source.entityType === 'Product' && source.field === 'name'
              ? 'missing'
              : source.entityType === 'ProductFeature' && source.entityId === feature.id && source.field === 'summary'
                ? 'stale'
                : 'current',
        }))
      );
      expect(queries).toHaveLength(queryCount + 1);
    }
  );

  async function attempt(entityType: 'Product' | 'Magazine' | 'ProductFeature', entityId: string, fields: string[]) {
    const job = await jobs.createJob({ entityType, entityId, fields });
    await jobs.claimJobLease({ jobId: job.id, leaseToken: 'current', leaseUntil: new Date(Date.now() + 60_000) });
    const snapshot = await store.read({ entityType, entityId, fields });
    const rows = snapshot.values.map(source => ({
      ...source,
      locale: 'en',
      value: source.value ? `English ${source.field}` : '',
      sourceHash: 'provider-must-not-own-hash',
      model: 'provider',
      promptVersion: 'provider-version',
    }));
    return {
      job,
      snapshot,
      rows,
      model: 'verified-model',
      promptVersion: 'verified-version',
      jobId: job.id,
      leaseToken: 'current',
    };
  }

  async function runGraphQL(query: string, variables: Record<string, unknown>, admin = true) {
    const response = await server.executeOperation(
      { query, variables },
      { contextValue: { getRoles: async () => (admin ? [AuthRole.Admin] : []) } }
    );
    if (response.body.kind !== 'single') throw new Error('Expected a single GraphQL result');
    return response.body.singleResult;
  }

  it('finds public products by their translated or corrected English name', async () => {
    const seeded = await Promise.all([seedProduct(), seedProduct(), seedProduct(), seedProduct()]);
    const [exact, partial, corrected, draft] = seeded.map(({ product }) => product.id);
    await db
      .update(products)
      .set({ publishedAt: new Date() })
      .where(inArray(products.id, [exact!, partial!, corrected!]));
    const nameRow = (entityId: string, value: string) => ({
      entityType: 'Product',
      entityId,
      locale: 'en',
      field: 'name',
      value,
      sourceHash: computeSourceHash('이름', 'name'),
    });
    await db
      .insert(translations)
      .values([
        nameRow(exact!, 'Quiet Trails'),
        nameRow(partial!, 'Quiet Trails Desktop'),
        nameRow(draft!, 'Quiet Trails'),
        { ...nameRow(corrected!, 'Quiet Trails'), field: 'summary' },
      ]);
    const find = (name: string, limit = 10) => repository.findProductsByName({ name, locale: 'en', limit });

    const both = [
      { entityId: exact, exact: true },
      { entityId: partial, exact: false },
    ];
    expect(await find('quiet trails')).toEqual(both);
    expect(await find('QuietTrails')).toEqual(both);
    expect(await find('quiet', 1)).toHaveLength(1);
    expect(await find('%')).toEqual([]);

    await db
      .insert(translationOverrides)
      .values({ ...nameRow(corrected!, 'Hushed Path'), sourceRevision: 0n, revision: 1 });
    expect(await find('hushed path')).toEqual([{ entityId: corrected, exact: true }]);

    await db
      .update(translationOverrides)
      .set({ value: 'Hushed\u00a0Path' })
      .where(eq(translationOverrides.entityId, corrected!));
    expect(await find('hushed path')).toEqual([{ entityId: corrected, exact: true }]);
  });

  it('finds public products only by the English name their page shows now', async () => {
    const seeded = await Promise.all([seedProduct(), seedProduct()]);
    const [edited, current] = seeded.map(({ product }) => product).sort((a, b) => (a.id < b.id ? -1 : 1));
    await db
      .update(products)
      .set({ publishedAt: new Date() })
      .where(inArray(products.id, [edited!.id, current!.id]));
    const nameRow = (entityId: string, value: string, source = '이름') => ({
      entityType: 'Product',
      entityId,
      locale: 'en',
      field: 'name',
      value,
      sourceHash: computeSourceHash(source, 'name'),
    });
    await db
      .insert(translations)
      .values([nameRow(edited!.id, 'Amber Harbor'), nameRow(current!.id, 'Amber Harbor Desktop')]);
    const find = (name: string, limit = 10) => repository.findProductsByName({ name, locale: 'en', limit });
    const shownName = async () => {
      const result = await runGraphQL(
        'query ($slug: String!) { productBySlug(slug: $slug, locale: "en") { name } }',
        { slug: edited!.slug },
        false
      );
      return result.data?.['productBySlug'];
    };
    const partial = { entityId: current!.id, exact: false };

    expect(await shownName()).toEqual({ name: 'Amber Harbor' });
    expect(await find('amber harbor')).toEqual([{ entityId: edited!.id, exact: true }, partial]);

    await db
      .insert(translationOverrides)
      .values({ ...nameRow(edited!.id, 'Copper Bay'), sourceRevision: 0n, revision: 1 });
    expect(await shownName()).toEqual({ name: 'Copper Bay' });
    expect(await find('amber harbor')).toEqual([partial]);
    expect(await find('amber', 1)).toEqual([partial]);
    expect(await find('copperbay')).toEqual([{ entityId: edited!.id, exact: true }]);

    await new EditProduct(productRepository).execute({ id: edited!.id, name: '새 이름' });
    expect(await shownName()).toEqual({ name: '새 이름' });
    expect(await find('amber harbor')).toEqual([partial]);
    expect(await find('copper bay')).toEqual([]);

    await db
      .update(translations)
      .set(nameRow(edited!.id, 'Amber Harbor Pro', '새 이름'))
      .where(eq(translations.entityId, edited!.id));
    expect(await shownName()).toEqual({ name: 'Amber Harbor Pro' });
    expect(await find('AmberHarbor Pro')).toEqual([{ entityId: edited!.id, exact: true }]);
    expect(await find('amber harbor')).toEqual([{ entityId: edited!.id, exact: false }, partial]);
  });

  it('번역한 소개의 강조된 서비스 이름을 영어로 교정해 저장하고 영문 명령과 태그 변경은 거절한다', async () => {
    const { product } = await seedProduct();
    const source =
      '<p>오늘은 메신저, <code>카카오톡</code>을 소개합니다. <code>npm install</code></p><pre><code>설치 안내</code></pre>';
    await db.update(products).set({ description: source, publishedAt: new Date() }).where(eq(products.id, product.id));
    const corrected =
      '<p>Today: the messenger <code>KakaoTalk</code>. <code>npm install</code></p><pre><code>설치 안내</code></pre>';
    const save = (value: string) =>
      runGraphQL(
        `mutation ($input: SaveAdminProductTranslationOverrideInput!) {
          saveAdminProductTranslationOverride(input: $input)
        }`,
        {
          input: {
            productId: product.id,
            field: 'description',
            sourceHash: computeSourceHash(source, 'description'),
            sourceRevision: '0',
            value,
          },
        },
        true
      );
    for (const invalid of [
      corrected.replace('npm install', 'npm add'),
      corrected.replace('설치 안내', 'Install guide'),
      corrected.replace('<code>KakaoTalk</code>', 'KakaoTalk'),
      corrected.replace('<code>KakaoTalk</code>', '<code>Kakao</code><code>Talk</code>'),
    ])
      expect((await save(invalid)).errors?.[0]?.extensions?.['code']).toBe('BAD_USER_INPUT');
    expect((await save(corrected)).errors).toBeUndefined();
    expect(
      (
        await runGraphQL(
          `query ($slug: String!) { productBySlug(slug: $slug, locale: "en") { description } }`,
          { slug: product.slug },
          false
        )
      ).data
    ).toMatchObject({ productBySlug: { description: corrected } });
  });

  it('keeps a manual correction through worker commits and applies source and revision checks on the real GraphQL path', async () => {
    const { product } = await seedProduct();
    const source =
      '<p><a href="https://example.com/help">도움말</a></p>\n\n`버전`\n\n[참고](https://example.com/reference)';
    await db.update(products).set({ description: source }).where(eq(products.id, product.id));
    const queries = {
      review: `query ($productId: String!) { adminProductTranslationReview(productId: $productId) {
        field source sourceRevision machineStatus machineValue manualStatus manualValue revision publishedValue publishedOrigin fallbackReason
      } }`,
      product: `query ($slug: String!) { productBySlug(slug: $slug, locale: "en") { name summary description } }`,
      save: `mutation ($input: SaveAdminProductTranslationOverrideInput!) {
        saveAdminProductTranslationOverride(input: $input)
      }`,
      remove: `mutation ($input: AdminProductTranslationOverrideInput!) { removeAdminProductTranslationOverride(input: $input) }`,
    };
    const review = () => runGraphQL(queries.review, { productId: product.id });
    const publicProduct = () => runGraphQL(queries.product, { slug: product.slug }, false);
    const input = {
      productId: product.id,
      field: 'description',
      sourceHash: computeSourceHash(source, 'description'),
      sourceRevision: '0',
    };
    const corrected = source.replace('도움말', 'Read the guide');
    const machine = source.replace('도움말', 'Help');
    const revisedMachine = source.replace('도움말', 'Updated help');
    const save = (value: string, expectedRevision?: number, admin = true, sourceRevision = input.sourceRevision) =>
      runGraphQL(queries.save, { input: { ...input, sourceRevision, expectedRevision, value } }, admin);

    expect((await runGraphQL(queries.review, { productId: product.id }, false)).errors).toHaveLength(1);
    expect((await save(corrected, undefined, false)).errors).toHaveLength(1);
    expect((await runGraphQL(queries.remove, { input }, false)).errors).toHaveLength(1);
    expect((await publicProduct()).data).toMatchObject({ productBySlug: null });
    expect((await review()).data).toMatchObject({
      adminProductTranslationReview: expect.arrayContaining([
        expect.objectContaining({ field: 'description', source, publishedValue: null, publishedOrigin: null }),
      ]),
    });
    await db.update(products).set({ publishedAt: new Date() }).where(eq(products.id, product.id));
    expect((await review()).data).toMatchObject({
      adminProductTranslationReview: expect.arrayContaining([
        expect.objectContaining({
          field: 'description',
          machineStatus: 'missing',
          publishedValue: source,
          fallbackReason: 'missing_machine',
        }),
      ]),
    });
    expect((await save(corrected.replace('/help', '/other'))).errors?.[0]?.extensions?.['code']).toBe('BAD_USER_INPUT');

    expect(
      (await save(corrected.replace('`버전`', '`<strong>Version</strong>`'))).errors?.[0]?.extensions?.['code']
    ).toBe('BAD_USER_INPUT');

    expect((await save(corrected.replace('/reference', '/other'))).errors?.[0]?.extensions?.['code']).toBe(
      'BAD_USER_INPUT'
    );

    const firstAttempt = await attempt('Product', product.id, ['description', 'summary']);
    const firstCommit = {
      ...firstAttempt,
      rows: firstAttempt.rows.map(row => (row.field === 'description' ? { ...row, value: machine } : row)),
    };
    expect(await store.commit(firstCommit)).toBe('completed');
    expect((await publicProduct()).data).toMatchObject({
      productBySlug: { description: machine, summary: 'English summary' },
    });
    const saved = await Promise.all([save(corrected), save(corrected)]);
    expect(saved.filter(result => result.data?.['saveAdminProductTranslationOverride'] === true)).toHaveLength(1);
    expect(saved.flatMap(result => result.errors ?? []).map(error => error.extensions?.['code'])).toEqual([
      'PRODUCT_TRANSLATION_OVERRIDE_STALE',
    ]);

    const retried = await attempt('Product', product.id, ['description', 'summary']);
    expect(
      await store.commit({
        ...retried,
        rows: retried.rows.map(row =>
          row.field === 'description' ? { ...row, value: revisedMachine } : { ...row, value: 'New summary' }
        ),
      })
    ).toBe('completed');
    expect((await publicProduct()).data).toMatchObject({
      productBySlug: { description: corrected, summary: 'New summary' },
    });
    expect(await repository.findProductOverrides([{ entityId: product.id, field: 'name' }])).toEqual([]);
    expect(
      await translationsService.getTranslation({
        entityType: 'Product',
        entityId: product.id,
        field: 'description',
        locale: 'en',
        koreanValue: source,
      })
    ).toBe(corrected);
    expect((await review()).data).toMatchObject({
      adminProductTranslationReview: expect.arrayContaining([
        expect.objectContaining({
          field: 'description',
          manualValue: corrected,
          machineValue: revisedMachine,
          publishedOrigin: 'manual',
          revision: 1,
        }),
      ]),
    });
    expect((await runGraphQL(queries.remove, { input: { ...input, expectedRevision: 1 } })).errors).toBeUndefined();
    expect((await publicProduct()).data).toMatchObject({ productBySlug: { description: revisedMachine } });
    expect((await save(corrected)).errors?.[0]?.extensions?.['code']).toBe('PRODUCT_TRANSLATION_OVERRIDE_STALE');
    expect((await save(corrected, 2)).errors).toBeUndefined();

    const summaryInput = { ...input, field: 'summary', sourceHash: computeSourceHash(product.summary, 'summary') };
    const summaryCorrection = '🧪'.repeat(255);
    const saveSummary = (value: string) => runGraphQL(queries.save, { input: { ...summaryInput, value } });
    expect((await saveSummary(`${summaryCorrection}x`)).errors?.[0]?.extensions?.['code']).toBe('BAD_USER_INPUT');
    expect((await saveSummary(`  ${summaryCorrection}  `)).errors).toBeUndefined();

    const changed = source.replace('도움말', '새 도움말');
    const editProduct = new EditProduct(productRepository);
    const history = new PostgresqlProductContentHistory(db);
    await editProduct.execute({ id: product.id, name: '바뀐 이름', description: changed });
    const edited = await history.snapshot(product.id, undefined, false);
    expect(edited?.description).toBe(changed);
    expect(edited).not.toBeNull();
    const restored = await history.restore({
      productId: product.id,
      editorId: 'fixture-editor',
      expectedRevision: edited!.revision,
      sourceRevision: edited!.revision,
      restoreBefore: true,
    });
    expect(restored).toMatchObject({ status: 'saved', product: { description: source } });
    const restoredRevision = (edited!.revision + 1n).toString();
    expect((await publicProduct()).data).toMatchObject({
      productBySlug: { description: revisedMachine, summary: summaryCorrection },
    });
    expect((await review()).data).toMatchObject({
      adminProductTranslationReview: expect.arrayContaining([
        expect.objectContaining({
          field: 'description',
          sourceRevision: restoredRevision,
          manualValue: corrected,
          manualStatus: 'stale',
          publishedOrigin: 'machine',
        }),
        expect.objectContaining({ field: 'summary', sourceRevision: '0', manualStatus: 'current' }),
      ]),
    });
    expect((await save(corrected, 3)).errors?.[0]?.extensions?.['code']).toBe('PRODUCT_TRANSLATION_OVERRIDE_STALE');
    const staleName = {
      ...input,
      field: 'name',
      sourceHash: computeSourceHash(product.name, 'name'),
      value: 'Stale draft before a correction existed',
    };
    expect((await runGraphQL(queries.save, { input: staleName })).errors?.[0]?.extensions?.['code']).toBe(
      'PRODUCT_TRANSLATION_OVERRIDE_STALE'
    );
    expect((await save(corrected, 3, true, restoredRevision)).errors).toBeUndefined();
    expect((await publicProduct()).data).toMatchObject({ productBySlug: { description: corrected } });

    const locked = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const write = writerDb.transaction(async tx => {
      await lockProductSource(tx as never, product.id);
      locked.resolve();
      await release.promise;
      await tx.update(products).set({ description: changed }).where(eq(products.id, product.id));
    });
    await locked.promise;
    const pendingSave = save(corrected, 4, true, restoredRevision);
    let waiting = false;
    try {
      waiting = await waitForReaderLock();
    } finally {
      release.resolve();
    }
    await write;
    expect(waiting).toBe(true);
    expect((await pendingSave).errors?.[0]?.extensions?.['code']).toBe('PRODUCT_TRANSLATION_OVERRIDE_STALE');
    expect((await publicProduct()).data).toMatchObject({
      productBySlug: { description: changed, summary: summaryCorrection },
    });
    expect((await review()).data).toMatchObject({
      adminProductTranslationReview: expect.arrayContaining([
        expect.objectContaining({
          field: 'description',
          manualValue: corrected,
          manualStatus: 'stale',
          machineStatus: 'stale',
          publishedOrigin: 'source',
          publishedValue: changed,
          fallbackReason: 'stale_machine',
        }),
      ]),
    });
    await writerDb.update(products).set({ visibilityPaused: true }).where(eq(products.id, product.id));
    expect(await repository.findProductOverrides([{ entityId: product.id, field: 'description' }])).toEqual([]);
    expect((await publicProduct()).data).toMatchObject({ productBySlug: null });
    expect((await review()).data).toMatchObject({
      adminProductTranslationReview: expect.arrayContaining([
        expect.objectContaining({
          field: 'description',
          manualValue: corrected,
          publishedValue: null,
          publishedOrigin: null,
        }),
      ]),
    });
  });

  it.each([
    ['공개한', { publishedAt: new Date() }],
    ['발행 전', { publishedAt: null }],
    ['공개를 중지한', { publishedAt: new Date(), visibilityPaused: true }],
  ])('%s 서비스의 영어 교정은 원문을 고치기 전까지 최신 번역으로 판정한다', async (_, visibility) => {
    const { product } = await seedProduct();
    await db.update(products).set(visibility).where(eq(products.id, product.id));
    const freshness = async () =>
      (await translationResolver.translationFreshness('Product', product.id, ['name', 'summary'])).map(
        row => row.status
      );
    expect(await freshness()).toEqual(['missing', 'missing']);

    const saved = await runGraphQL(
      `mutation ($input: SaveAdminProductTranslationOverrideInput!) { saveAdminProductTranslationOverride(input: $input) }`,
      {
        input: {
          productId: product.id,
          field: 'summary',
          sourceHash: computeSourceHash(product.summary, 'summary'),
          sourceRevision: '0',
          value: 'Hand-written summary',
        },
      }
    );
    expect(saved.errors).toBeUndefined();
    expect(await freshness()).toEqual(['missing', 'current']);

    await new EditProduct(productRepository).execute({ id: product.id, summary: '바뀐 요약' });
    expect(await freshness()).toEqual(['missing', 'missing']);
  });

  it.each(['product', 'generic', 'mixed'] as const)(
    '%s 동시 수동 요청은 두 연결에서 같은 활성 번역 작업을 반환한다',
    async entry => {
      const { product } = await seedProduct();
      const bothRead = Promise.withResolvers<void>();
      let reads = 0;
      const queue = { sendJob: vi.fn().mockResolvedValue(true) };
      const services = [db, writerDb].map(database => {
        const source = new PostgresqlTranslationSourceStore(database as never);
        const fencedSource: TranslationSourceStore = {
          read: async request => {
            const snapshot = await source.read(request);
            if (++reads === 2) bothRead.resolve();
            await bothRead.promise;
            return snapshot;
          },
          readMagazineSources: ids => source.readMagazineSources(ids),
          commit: input => source.commit(input),
          createRetryJob: id => source.createRetryJob(id),
        };
        return new TranslationJobService(
          { execute: async () => product } as unknown as GetProduct,
          {} as never,
          new PostgresqlTranslationJobRepository(database as never),
          fencedSource,
          queue as unknown as TranslationQueueService
        );
      });
      const results = await Promise.all(
        services.map((service, index) =>
          entry === 'product' || (entry === 'mixed' && index === 0)
            ? service.requestProductTranslationJob(product.id)
            : service.requestTranslationJob('Product', product.id, [
                'features',
                'description',
                'summary',
                'name',
                'name',
              ])
        )
      );
      expect(results[0]!.id).toBe(results[1]!.id);
      expect(results.map(job => job.status)).toEqual(['pending', 'pending']);
      expect(await db.select().from(translationJobs).where(eq(translationJobs.entityId, product.id))).toHaveLength(1);
      expect(queue.sendJob.mock.calls.map(([payload]) => payload.jobId)).toEqual([results[0]!.id, results[0]!.id]);
    }
  );

  it('같은 실패 작업의 동시 재시도와 전송 실패 뒤 재요청은 최신 intent에 연결된 한 작업을 사용한다', async () => {
    const { product } = await seedProduct();
    const [original] = await db
      .insert(translationJobs)
      .values({
        entityType: 'Product',
        entityId: product.id,
        fields: ['summary'],
        status: 'failed',
      })
      .returning();
    const [intent] = await db
      .insert(productContentSyncIntents)
      .values({
        productId: product.id,
        sourceRevision: 1n,
        kind: 'translation',
        status: 'failed',
        translationJobId: original!.id,
      })
      .returning();
    const queue = {
      sendJob: vi.fn().mockRejectedValueOnce(new Error('queue unavailable')).mockResolvedValue(true),
    };
    const services = [db, writerDb].map(
      database =>
        new TranslationJobService(
          {} as never,
          {} as never,
          new PostgresqlTranslationJobRepository(database as never),
          new PostgresqlTranslationSourceStore(database as never),
          queue as unknown as TranslationQueueService
        )
    );
    const first = await Promise.all(services.map(service => service.retryProductTranslationJob(original!.id)));
    expect(new Set(first.map(job => job.id)).size).toBe(1);
    expect(first.map(job => job.queued).sort((left, right) => Number(left) - Number(right))).toEqual([false, true]);
    const retry = first[0]!;
    expect(retry).toMatchObject({
      status: 'pending',
      retryOfJobId: original!.id,
      fields: ['summary'],
    });
    const replay = await services[0]!.retryProductTranslationJob(original!.id);
    expect(replay).toMatchObject({ id: retry.id, queued: true });
    expect(queue.sendJob.mock.calls.map(([payload]) => payload.jobId)).toEqual([retry.id, retry.id, retry.id]);
    expect(await db.select().from(translationJobs).where(eq(translationJobs.retryOfJobId, original!.id))).toHaveLength(
      1
    );
    expect(
      (await db.select().from(productContentSyncIntents).where(eq(productContentSyncIntents.id, intent!.id)))[0]
    ).toMatchObject({ translationJobId: retry.id, status: 'pending' });

    await db.update(translationJobs).set({ status: 'failed' }).where(eq(translationJobs.id, retry.id));
    expect(await services[1]!.retryProductTranslationJob(original!.id)).toMatchObject({
      id: retry.id,
      status: 'failed',
      queued: false,
    });
    expect(queue.sendJob).toHaveBeenCalledTimes(3);
    const next = await services[0]!.retryProductTranslationJob(retry.id);
    expect(next.id).not.toBe(retry.id);
    expect(next).toMatchObject({
      retryOfJobId: retry.id,
      status: 'pending',
      queued: true,
    });
    expect(
      (await db.select().from(productContentSyncIntents).where(eq(productContentSyncIntents.id, intent!.id)))[0]
    ).toMatchObject({ translationJobId: next.id, status: 'pending' });
  });

  it.each([
    ['직접 연결', false],
    ['다음 재시도까지 연결', true],
  ] as const)('%s 상태에서 중복된 기존 후속 작업 중 intent에 연결된 계보를 사용한다', async (_state, advanced) => {
    const { product } = await seedProduct();
    const fields = ['summary'];
    const [original] = await db
      .insert(translationJobs)
      .values({ entityType: 'Product', entityId: product.id, fields, status: 'failed' })
      .returning();
    const [, linked] = await db
      .insert(translationJobs)
      .values(
        [new Date('2026-01-01'), new Date('2026-01-02')].map(createdAt => ({
          entityType: 'Product',
          entityId: product.id,
          fields,
          status: 'failed',
          retryOfJobId: original!.id,
          idempotencyKey: `retry:${original!.id}:${randomUUID()}`,
          createdAt,
        }))
      )
      .returning();
    const successor = advanced
      ? await jobs.createJob({
          entityType: 'Product',
          entityId: product.id,
          fields,
          retryOfJobId: linked!.id,
        })
      : undefined;
    const [intent] = await db
      .insert(productContentSyncIntents)
      .values({
        productId: product.id,
        sourceRevision: 1n,
        kind: 'translation',
        status: 'failed',
        translationJobId: successor?.id ?? linked!.id,
      })
      .returning();

    expect((await store.createRetryJob(original!.id)).id).toBe(linked!.id);
    const next = successor ?? (await store.createRetryJob(linked!.id));
    expect(next.retryOfJobId).toBe(linked!.id);
    expect(
      (await db.select().from(productContentSyncIntents).where(eq(productContentSyncIntents.id, intent!.id)))[0]
    ).toMatchObject({ translationJobId: next.id });
    expect((await store.createRetryJob(original!.id)).id).toBe(linked!.id);
    expect(await db.select().from(translationJobs).where(eq(translationJobs.retryOfJobId, original!.id))).toHaveLength(
      2
    );
  });

  it('발행 intent가 없는 실패 작업도 기존에 등록된 후속 작업을 다시 사용한다', async () => {
    const entityId = randomUUID();
    const [original] = await db
      .insert(translationJobs)
      .values({
        entityType: 'Magazine',
        entityId,
        fields: ['title'],
        status: 'failed',
      })
      .returning();
    const [legacy] = await db
      .insert(translationJobs)
      .values({
        entityType: 'Magazine',
        entityId,
        fields: ['title'],
        retryOfJobId: original!.id,
        idempotencyKey: `retry:${original!.id}:${randomUUID()}`,
        status: 'completed',
      })
      .returning();
    const retry = await store.createRetryJob(original!.id);
    expect(retry).toMatchObject({ id: legacy!.id, status: 'completed' });
    expect(await db.select().from(translationJobs).where(eq(translationJobs.entityId, entityId))).toHaveLength(2);
  });

  it('필드 순서·중복은 같은 범위이고 대상·언어·필드 집합이 다르면 별도 작업이다', async () => {
    const request = {
      entityType: 'ProductFeature' as const,
      entityId: randomUUID(),
      fields: ['summary', 'name'],
    };
    const first = await jobs.findOrCreateActiveJob(request);
    const second = await new PostgresqlTranslationJobRepository(writerDb as never).findOrCreateActiveJob({
      ...request,
      fields: ['name', 'summary', 'name'],
    });
    expect(second.id).toBe(first.id);
    const differentScopes = await Promise.all([
      jobs.findOrCreateActiveJob({ ...request, fields: ['summary'] }),
      jobs.findOrCreateActiveJob({ ...request, locale: 'fr' }),
      jobs.findOrCreateActiveJob({ ...request, entityType: 'Product' }),
      jobs.findOrCreateActiveJob({ ...request, entityId: randomUUID() }),
    ]);
    expect(new Set([first, ...differentScopes].map(job => job.id)).size).toBe(5);
    for (const status of ['completed', 'failed', 'superseded'] as const) {
      await db.update(translationJobs).set({ status }).where(eq(translationJobs.id, second.id));
      const replacement = await jobs.findOrCreateActiveJob(request);
      expect(replacement.id).not.toBe(second.id);
      expect(replacement.status).toBe('pending');
      second.id = replacement.id;
    }
  });

  it('더 최근의 다른 범위 작업이 있어도 기존 legacy Product bundle을 재사용한다', async () => {
    const entityId = randomUUID();
    const [legacy] = await db.insert(translationJobs).values({ entityType: 'Product', entityId }).returning();
    const narrow = await jobs.createJob({
      entityType: 'Product',
      entityId,
      fields: ['summary'],
    });
    const bundle = await jobs.findOrCreateActiveJob({
      entityType: 'Product',
      entityId,
      fields: ['features', 'name', 'description', 'summary'],
    });
    expect(bundle.id).toBe(legacy!.id);
    expect(bundle.fields).toBeNull();
    expect(
      (
        await jobs.findOrCreateActiveJob({
          entityType: 'Product',
          entityId,
          fields: ['summary'],
        })
      ).id
    ).toBe(narrow.id);
  });

  it('관리자 매거진 번역 상태 50건은 단건 판정과 같고 잘못된 입력과 접근을 차단한다', async () => {
    const [first, second, ...rest] = await db
      .insert(magazines)
      .values(
        Array.from({ length: 50 }, (_, index) => ({
          title: `매거진 ${index}`,
          summary: index === 1 ? '두 번째 요약' : null,
          content: index === 1 ? '<p>두 번째 본문</p>' : null,
          slug: randomUUID(),
          publishedAt: index === 1 ? new Date('2026-12-01T00:00:00.000Z') : null,
          backgroundImageUrl: 'https://example.com/background.png',
          authorId: 'synthetic',
        }))
      )
      .returning();
    const ids = [first!, second!, ...rest].map(magazine => magazine.id);
    const fields = ['title', 'summary', 'content'];
    const run = (entityIds: string[], admin = true) =>
      runGraphQL(
        `query ($ids: [String!]!) {
          magazineTranslationFreshness(entityIds: $ids) { entityType entityId field status }
        }`,
        { ids: entityIds },
        admin
      );

    try {
      await repository.upsertMany([
        {
          entityType: 'Magazine',
          entityId: first!.id,
          locale: 'en',
          field: 'title',
          value: 'Current English title',
          model: 'fixture-model',
          promptVersion: 'v2',
          sourceHash: createHash('sha256').update(first!.title).digest('hex'),
        },
        {
          entityType: 'Magazine',
          entityId: second!.id,
          locale: 'en',
          field: 'title',
          value: 'Stale English title',
          model: 'fixture-model',
          promptVersion: 'v2',
          sourceHash: createHash('sha256').update('이전 제목').digest('hex'),
        },
      ]);
      const result = await run(ids);
      expect(result.errors).toBeUndefined();
      const rows = result.data!.magazineTranslationFreshness as Awaited<
        ReturnType<TranslationQueryResolver['magazineTranslationFreshness']>
      >;
      expect(rows).toHaveLength(150);
      const single = await Promise.all(ids.map(id => translationResolver.translationFreshness('Magazine', id, fields)));
      const forId = (id: string) => rows.filter(row => row.entityId === id);
      for (const [index, id] of ids.entries()) {
        expect(forId(id)).toEqual(single[index]);
      }
      expect(forId(first!.id).map(row => [row.field, row.status])).toEqual([
        ['content', 'current'],
        ['summary', 'current'],
        ['title', 'current'],
      ]);
      expect(forId(second!.id).map(row => [row.field, row.status])).toEqual([
        ['content', 'missing'],
        ['summary', 'missing'],
        ['title', 'stale'],
      ]);

      expect((await run([first!.id, 'deleted-magazine', first!.id])).data).toEqual({
        magazineTranslationFreshness: forId(first!.id),
      });
      expect((await run([])).data).toEqual({ magazineTranslationFreshness: [] });

      for (const invalid of [[...ids, first!.id], [' '], ['a'.repeat(27)]]) {
        expect((await run(invalid)).errors?.[0]?.extensions?.code).toBe('translation/invalid-magazine-ids');
      }
      const denied = await run([first!.id], false);
      expect(denied.errors?.[0]?.extensions?.code).toMatch(/UNAUTHENTICATED|UNAUTHORIZED/);
      expect(denied.data).toBeNull();
      expect(await db.select().from(translationJobs).where(inArray(translationJobs.entityId, ids))).toEqual([]);
    } finally {
      await db
        .delete(translations)
        .where(and(eq(translations.entityType, 'Magazine'), inArray(translations.entityId, ids)));
      await db.delete(magazines).where(inArray(magazines.id, ids));
    }
  });

  it.each(['Magazine', 'ProductFeature'] as const)('%s 범용 요청도 기존 활성 작업을 재사용한다', async entityType => {
    const { feature } = await seedProduct();
    const [magazine] = await db
      .insert(magazines)
      .values({
        title: '제목',
        summary: '요약',
        content: '본문',
        slug: randomUUID(),
        backgroundImageUrl: 'https://example.com/background.png',
        authorId: 'synthetic',
      })
      .returning();
    const entityId = entityType === 'Magazine' ? magazine!.id : feature.id;
    const fields = entityType === 'Magazine' ? ['title', 'summary'] : ['name', 'summary'];
    const queue = { sendJob: vi.fn().mockResolvedValue(true) };
    const service = new TranslationJobService(
      {} as never,
      {} as never,
      jobs,
      store,
      queue as unknown as TranslationQueueService
    );
    const first = await service.requestTranslationJob(entityType, entityId, fields);
    const second = await service.requestTranslationJob(entityType, entityId, [...fields].reverse());
    expect(first.id).toBe(second.id);
    expect(queue.sendJob).toHaveBeenCalledTimes(2);
    expect(await db.select().from(translationJobs).where(eq(translationJobs.entityId, entityId))).toHaveLength(1);
  });

  it('같은 작업의 중복 큐 전달은 한 attempt만 실행하고 실행 중 요청은 다시 전송하지 않는다', async () => {
    const { feature } = await seedProduct();
    const entered = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const provider = {
      translateSingle: vi.fn(async () => {
        entered.resolve();
        await finish.promise;
        return {
          translatedText: 'Feature name',
          sourceHash: 'untrusted',
          model: 'fixture-model',
          promptVersion: 'v2',
        };
      }),
      translateProductBundle: vi.fn(),
    };
    const queue = { sendJob: vi.fn().mockResolvedValue(true) };
    const services = [db, writerDb].map(
      database =>
        new TranslationJobService(
          {} as never,
          provider,
          new PostgresqlTranslationJobRepository(database as never),
          new PostgresqlTranslationSourceStore(database as never),
          queue as unknown as TranslationQueueService
        )
    );
    const requested = await services[0]!.requestTranslationJob('ProductFeature', feature.id, ['name']);
    expect((await services[1]!.requestTranslationJob('ProductFeature', feature.id, ['name'])).id).toBe(requested.id);
    expect(queue.sendJob).toHaveBeenCalledTimes(2);
    const identity = { entityType: 'ProductFeature', entityId: feature.id };
    const running = services[0]!.executeTranslationJob(requested.id, identity, {
      leaseToken: 'first-delivery',
    });
    try {
      await entered.promise;
      await services[1]!.executeTranslationJob(requested.id, identity, {
        leaseToken: 'duplicate-delivery',
      });
      const active = await services[1]!.requestTranslationJob('ProductFeature', feature.id, ['name']);
      expect(active).toMatchObject({
        id: requested.id,
        status: 'in_progress',
        attemptCount: 1,
        queued: true,
      });
      expect(queue.sendJob).toHaveBeenCalledTimes(2);
      expect(provider.translateSingle).toHaveBeenCalledTimes(1);
    } finally {
      finish.resolve();
      await running;
    }
    expect(await jobs.findJobById(requested.id)).toMatchObject({
      status: 'completed',
      attemptCount: 1,
    });
    expect(await repository.findByEntity({ ...identity, locale: 'en' })).toMatchObject([
      { field: 'name', value: 'Feature name' },
    ]);
  });

  it.each(['worker', 'recovery', 'retry'] as const)(
    '시도를 모두 쓴 번역 작업은 %s가 실패로 닫고 실패했다고 알린다',
    async closedBy => {
      const { product } = await seedProduct();
      const job = await jobs.findOrCreateActiveJob({ entityType: 'Product', entityId: product.id, fields: ['name'] });
      await db
        .update(translationJobs)
        .set({
          status: 'in_progress',
          message: 'LLM으로 영문 번역을 생성하고 있습니다...',
          attemptCount: 3,
          leaseToken: 'last-attempt',
          leaseUntil: closedBy === 'retry' ? new Date(Date.now() + 60_000) : new Date(0),
          nextDispatchAt: new Date(0),
          runNotBefore: new Date(0),
          updatedAt: new Date(0),
        })
        .where(eq(translationJobs.id, job.id));

      if (closedBy === 'worker') {
        await jobs.claimJobLease({ jobId: job.id, leaseToken: 'next', leaseUntil: new Date(Date.now() + 60_000) });
      } else if (closedBy === 'recovery') {
        await jobs.findRecoverableJobs({ now: new Date() });
      } else {
        await jobs.retryJobLease(job.id, 'last-attempt', 'LLM_UNAVAILABLE');
      }

      expect(await jobs.findJobById(job.id)).toMatchObject({ status: 'failed', message: '번역에 실패했습니다.' });
    }
  );

  it('수동 활성 작업이 있어도 새 canonical revision의 자동 번역 등록과 supersede를 유지한다', async () => {
    const { product } = await seedProduct();
    const fields = ['name', 'summary', 'description', 'features'];
    const manual = await jobs.findOrCreateActiveJob({
      entityType: 'Product',
      entityId: product.id,
      fields,
    });
    const write = (changes: Partial<typeof products.$inferInsert>) =>
      writerDb.transaction(async tx => {
        await lockProductSource(tx as never, product.id);
        const finish = await beginProductContentWrite(tx as never, product.id);
        await tx.update(products).set(changes).where(eq(products.id, product.id));
        await finish();
      });
    await write({ publishedAt: new Date() });
    const [first] = await db
      .select()
      .from(productContentSyncIntents)
      .where(
        and(eq(productContentSyncIntents.productId, product.id), eq(productContentSyncIntents.kind, 'translation'))
      );
    expect(first!.translationJobId).not.toBe(manual.id);
    expect(first!.sourceRevision).toBe(0n);
    expect(
      (
        await jobs.findOrCreateActiveJob({
          entityType: 'Product',
          entityId: product.id,
          fields,
        })
      ).id
    ).toBe(first!.translationJobId);
    await write({ summary: '새 revision의 요약' });
    const intents = await db
      .select()
      .from(productContentSyncIntents)
      .where(
        and(eq(productContentSyncIntents.productId, product.id), eq(productContentSyncIntents.kind, 'translation'))
      );
    const latest = intents.find(intent => intent.sourceRevision === 1n)!;
    expect(latest.translationJobId).not.toBe(first!.translationJobId);
    expect(await jobs.findJobById(first!.translationJobId!)).toMatchObject({
      status: 'superseded',
      message: '원문이 변경되어 번역 결과를 폐기했습니다.',
    });
    expect(await jobs.findJobById(latest.translationJobId!)).toMatchObject({
      status: 'pending',
    });
    expect(await jobs.findJobById(manual.id)).toMatchObject({
      status: 'pending',
    });
    expect(
      (
        await jobs.findOrCreateActiveJob({
          entityType: 'Product',
          entityId: product.id,
          fields,
        })
      ).id
    ).toBe(latest.translationJobId);
  });

  it.each([
    ['Product', 'description'],
    ['Magazine', 'content'],
  ] as const)(
    '%s %s whitespace edits invalidate public reads and freshness; retranslation recovers',
    async (entityType, field) => {
      const { product } = await seedProduct();
      const [magazine] = await db
        .insert(magazines)
        .values({
          title: '제목',
          summary: '요약',
          content: '    코드 ',
          backgroundImageUrl: 'https://example.com/background.png',
          authorId: 'author',
          slug: randomUUID(),
        })
        .returning();
      const entityId = entityType === 'Product' ? product.id : magazine!.id;
      const update = async (value: string) => {
        if (entityType === 'Product')
          await db.update(products).set({ description: value }).where(eq(products.id, entityId));
        else await db.update(magazines).set({ content: value }).where(eq(magazines.id, entityId));
      };
      const service = new TranslationService(repository);
      const resolver = new TranslationQueryResolver({} as never, repository, store);
      const read = (koreanValue: string) =>
        service.getTranslation({
          entityType,
          entityId,
          field,
          locale: 'en',
          koreanValue,
        });
      const freshness = async () => (await resolver.translationFreshness(entityType, entityId, [field]))[0]!.status;
      await update('    코드 ');
      const input = await attempt(entityType, entityId, [field]);
      expect(await store.commit(input)).toBe('completed');
      expect(await read('    코드 ')).toBe(`English ${field}`);
      expect(await freshness()).toBe('current');
      for (const changed of ['코드 ', '    코드']) {
        await update(changed);
        expect(await read(changed)).toBe(changed);
        expect(await freshness()).toBe('stale');
      }
      const retried = await attempt(entityType, entityId, [field]);
      expect(await store.commit(retried)).toBe('completed');
      expect(await read('    코드')).toBe(`English ${field}`);
      expect(await freshness()).toBe('current');
      await repository.upsert({
        entityType,
        entityId,
        field,
        locale: 'en',
        value: 'Legacy English',
        sourceHash: createHash('sha256').update('코드').digest('hex'),
        model: 'legacy',
        promptVersion: 'legacy',
      });
      await update('코드');
      expect(await read('코드')).toBe('코드');
      expect(await freshness()).toBe('stale');
    }
  );

  it('source/token/全rows/completed를 한 commit으로 저장하며 실제 DB job hash는 server snapshot이다', async () => {
    const { product } = await seedProduct();
    const input = await attempt('Product', product.id, ['name', 'summary', 'description', 'features']);
    expect(await store.commit(input)).toBe('completed');
    const job = await jobs.findJobById(input.job.id);
    expect(job).toMatchObject({
      status: 'completed',
      sourceHash: input.snapshot.sourceHash,
      fields: ['name', 'summary', 'description', 'features'],
      model: 'verified-model',
    });
    const rows = await db.select().from(translations);
    const own = rows.filter(row =>
      input.rows.some(expected => row.entityType === expected.entityType && row.entityId === expected.entityId)
    );
    expect(own).toHaveLength(5);
    expect(
      own.every(
        row =>
          /^(document:v1:)?[a-f\d]{64}$/.test(row.sourceHash!) &&
          row.model === 'verified-model' &&
          row.promptVersion === 'verified-version'
      )
    ).toBe(true);
  });

  it.each(['edit', 'phantom', 'token', 'expiry'] as const)(
    '%s가 바뀌면 row 0건이고 기존 영어는 보존한다',
    async change => {
      const { product } = await seedProduct();
      const input = await attempt('Product', product.id, ['name', 'summary', 'description', 'features']);
      await repository.upsert({
        entityType: 'Product',
        entityId: product.id,
        locale: 'en',
        field: 'name',
        value: 'Prior human-approved English',
        sourceHash: 'prior-hash',
        model: 'prior-model',
        promptVersion: 'prior-version',
      });
      if (change === 'edit')
        await writerDb.transaction(async tx => {
          await lockProductSource(tx as never, product.id);
          await tx.update(products).set({ description: '후속 사람 편집' }).where(eq(products.id, product.id));
        });
      if (change === 'phantom')
        await writerDb.transaction(async tx => {
          await lockProductSource(tx as never, product.id);
          await tx
            .insert(productFeatures)
            .values({ productId: product.id, name: '새 기능', summary: '새 조건', emoji: '🔎' });
        });
      if (change === 'token')
        await db.update(translationJobs).set({ leaseToken: 'replacement' }).where(eq(translationJobs.id, input.job.id));
      if (change === 'expiry')
        await db
          .update(translationJobs)
          .set({ leaseUntil: new Date(0) })
          .where(eq(translationJobs.id, input.job.id));
      expect(await store.commit(input)).toBe(change === 'edit' || change === 'phantom' ? 'superseded' : 'lease_lost');
      expect(
        await repository.findByEntity({ entityType: 'Product', entityId: product.id, locale: 'en' })
      ).toMatchObject([{ value: 'Prior human-approved English', sourceHash: 'prior-hash' }]);
    }
  );

  it.each(['Asia/Seoul', 'America/Los_Angeles'])(
    'DB session 시간대가 %s여도 유효한 작업만 번역을 저장한다',
    async TimeZone => {
      const zoned = postgres(databaseUrl!, { max: 1, prepare: false, connection: { TimeZone } });
      const zonedStore = new PostgresqlTranslationSourceStore(drizzle(zoned) as never);
      try {
        const { product } = await seedProduct();
        const valid = await attempt('Product', product.id, ['name', 'summary']);
        expect(await zonedStore.commit(valid)).toBe('completed');

        const expired = await attempt('Product', product.id, ['name', 'summary']);
        const leaseUntil = new Date(Date.now() - 1000);
        await db.update(translationJobs).set({ leaseUntil }).where(eq(translationJobs.id, expired.job.id));
        vi.useFakeTimers({ toFake: ['Date'], now: leaseUntil.getTime() - 60_000 });
        try {
          await expect(zonedStore.commit(expired)).rejects.toThrow('Translation attempt expired during commit');
        } finally {
          vi.useRealTimers();
        }
        expect((await jobs.findJobById(expired.job.id))?.status).toBe('in_progress');
      } finally {
        await zoned.end({ timeout: 5 });
      }
    }
  );

  it.each(['번역 도중 원문 변경', '새 revision 등록', '기능 보관'] as const)(
    '일시 오류 뒤 %s으로 폐기한 번역에는 이전 시도의 오류가 남지 않는다',
    async change => {
      const { product, feature } = await seedProduct();
      const publish = (changes: Partial<typeof products.$inferInsert>) =>
        writerDb.transaction(async tx => {
          await lockProductSource(tx as never, product.id);
          const finish = await beginProductContentWrite(tx as never, product.id);
          await tx.update(products).set(changes).where(eq(products.id, product.id));
          await finish();
        });
      let jobId: string;
      if (change === '새 revision 등록') {
        await publish({ publishedAt: new Date() });
        const [intent] = await db
          .select()
          .from(productContentSyncIntents)
          .where(
            and(eq(productContentSyncIntents.productId, product.id), eq(productContentSyncIntents.kind, 'translation'))
          );
        jobId = intent!.translationJobId!;
      } else {
        const job = await jobs.createJob(
          change === '기능 보관'
            ? { entityType: 'ProductFeature', entityId: feature.id, fields: ['name', 'summary'] }
            : { entityType: 'Product', entityId: product.id, fields: ['name', 'summary'] }
        );
        jobId = job.id;
      }
      const claim = (leaseToken: string) =>
        jobs.claimJobLease({ jobId, leaseToken, leaseUntil: new Date(Date.now() + 60_000) });
      const first = await claim('first');
      await jobs.retryJobLease(jobId, 'first', '일시적인 연결 오류');
      expect(await jobs.findJobById(jobId)).toMatchObject({ status: 'pending', error: '일시적인 연결 오류' });
      await db
        .update(translationJobs)
        .set({ runNotBefore: new Date(0) })
        .where(eq(translationJobs.id, jobId));
      await claim('second');
      const snapshot = await store.read({
        entityType: first!.entityType as 'Product' | 'ProductFeature',
        entityId: first!.entityId,
        fields: first!.fields!,
      });
      if (change === '새 revision 등록') await publish({ summary: '새 요약' });
      else if (change === '기능 보관')
        await db.update(productFeatures).set({ archivedAt: new Date() }).where(eq(productFeatures.id, feature.id));
      else await writerDb.update(products).set({ summary: '새 요약' }).where(eq(products.id, product.id));

      expect(await store.commit({ jobId, leaseToken: 'second', snapshot })).toBe(
        change === '새 revision 등록' ? 'lease_lost' : 'superseded'
      );
      expect(await jobs.findJobById(jobId)).toMatchObject({
        status: 'superseded',
        message: '원문이 변경되어 번역 결과를 폐기했습니다.',
        error: null,
      });
      expect(
        await repository.findByEntity({ entityType: first!.entityType, entityId: first!.entityId, locale: 'en' })
      ).toEqual([]);
    }
  );

  it('재시도를 모두 쓴 번역 작업은 실패 원인을 유지한다', async () => {
    const { product } = await seedProduct();
    const job = await jobs.createJob({ entityType: 'Product', entityId: product.id, fields: ['name'] });
    for (let attemptCount = 1; attemptCount <= JOB_MAX_ATTEMPTS; attemptCount++) {
      await db
        .update(translationJobs)
        .set({ runNotBefore: new Date(0) })
        .where(eq(translationJobs.id, job.id));
      const leaseToken = `attempt-${attemptCount}`;
      await jobs.claimJobLease({ jobId: job.id, leaseToken, leaseUntil: new Date(Date.now() + 60_000) });
      await jobs.retryJobLease(job.id, leaseToken, '일시적인 연결 오류');
    }
    expect(await jobs.findJobById(job.id)).toMatchObject({ status: 'failed', error: '일시적인 연결 오류' });
  });

  it('terminal marker 실패는 이미 삽입한 모든 row를 rollback한다', async () => {
    const { product } = await seedProduct();
    const input = await attempt('Product', product.id, ['name', 'summary']);
    await connection`CREATE FUNCTION fail_translation_terminal() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.status = 'completed' THEN RAISE EXCEPTION 'terminal rollback'; END IF; RETURN NEW; END $$`;
    await connection`CREATE TRIGGER fail_translation_terminal BEFORE UPDATE ON translation_jobs FOR EACH ROW EXECUTE FUNCTION fail_translation_terminal()`;
    try {
      const failure = await store.commit(input).catch(error => error);
      expect(failure).toBeInstanceOf(Error);
      expect(failure.cause.message).toContain('terminal rollback');
    } finally {
      await connection`DROP TRIGGER fail_translation_terminal ON translation_jobs`;
      await connection`DROP FUNCTION fail_translation_terminal()`;
    }
    expect(await repository.findByEntity({ entityType: 'Product', entityId: product.id, locale: 'en' })).toEqual([]);
    expect((await jobs.findJobById(input.job.id))?.status).toBe('in_progress');
  });

  it('불완전한 field와 source 읽기 실패를 commit 전에 거부한다', async () => {
    const { product } = await seedProduct();
    const input = await attempt('Product', product.id, ['name', 'summary']);
    await expect(store.commit({ ...input, rows: input.rows.slice(0, 1) })).rejects.toThrow(/Incomplete/);
    await expect(store.commit({ ...input, snapshot: { ...input.snapshot, entityId: 'missing' } })).rejects.toThrow();
    expect(await repository.findByEntity({ entityType: 'Product', entityId: product.id, locale: 'en' })).toEqual([]);
  });

  it('Magazine와 ProductFeature도 stale source를 같은 commit에서 거부한다', async () => {
    const [magazine] = await db
      .insert(magazines)
      .values({
        title: '잡지',
        summary: '조건',
        content: '본문',
        slug: randomUUID(),
        backgroundImageUrl: 'https://example.com/background.png',
        authorId: 'synthetic',
      })
      .returning();
    const magazineInput = await attempt('Magazine', magazine!.id, ['title', 'summary', 'content']);
    await writerDb.update(magazines).set({ summary: '변경' }).where(eq(magazines.id, magazine!.id));
    expect(await store.commit(magazineInput)).toBe('superseded');
    const { product, feature } = await seedProduct();
    const featureInput = await attempt('ProductFeature', feature.id, ['name', 'summary']);
    await writerDb.transaction(async tx => {
      await lockProductSource(tx as never, product.id);
      await tx.update(productFeatures).set({ summary: '변경' }).where(eq(productFeatures.id, feature.id));
    });
    expect(await store.commit(featureInput)).toBe('superseded');
    expect(await repository.findByEntity({ entityType: 'ProductFeature', entityId: feature.id, locale: 'en' })).toEqual(
      []
    );
  });

  it.each(['sourceHash', 'model', 'promptVersion'] as const)(
    '단건/배치 %s 누락/null value 변경을 거부하고 같은 값 no-op은 #429 provenance를 보존한다',
    async missing => {
      const { product } = await seedProduct();
      const valid = {
        entityType: 'Product',
        entityId: product.id,
        field: 'name',
        locale: 'en',
        value: 'Old English',
        sourceHash: 'existing-hash',
        model: 'existing-model',
        promptVersion: 'existing-version',
      };
      await repository.upsert(valid);
      for (const value of [undefined, null]) {
        const invalid = { ...valid, value: 'Changed', [missing]: value } as unknown as UpsertTranslationParams;
        await expect(repository.upsert(invalid)).rejects.toThrow(/require sourceHash, model and promptVersion/);
        await expect(
          repository.upsertMany([{ ...valid, field: 'summary', value: 'New summary' }, invalid])
        ).rejects.toThrow();
        await repository.upsert({ ...invalid, value: 'Old English' });
      }
      const rows = await repository.findByEntity({ entityType: 'Product', entityId: product.id, locale: 'en' });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject(valid);
      await expect(
        repository.upsert({ ...valid, field: 'summary', model: null } as unknown as UpsertTranslationParams)
      ).rejects.toThrow();
    }
  );

  it('legacy Product NULL fields를 bundle로 읽고 실제 provider → service → transaction을 실행한다', async () => {
    const { product } = await seedProduct();
    const [job] = await db.insert(translationJobs).values({ entityType: 'Product', entityId: product.id }).returning();
    const llm = {
      getConfig: vi.fn().mockResolvedValue({ model: 'actual-provider-test' }),
      completion: vi.fn().mockImplementation(async (_model, messages) => {
        const json = messages[1].content.split('번역할 원본 데이터 (JSON):\n')[1].split('\n\n검토할 번역 초안:')[0];
        return {
          content: json
            .replaceAll('이름', 'Name')
            .replaceAll('요약', 'Summary')
            .replaceAll('설명', 'Description')
            .replaceAll('기능', 'Feature')
            .replaceAll('조건', 'Condition'),
        };
      }),
    };
    Container.set(TranslationProviderToken, new LlmTranslationProvider(llm as unknown as LlmClient));
    const service = new TranslationJobService(
      { execute: vi.fn() } as unknown as GetProduct,
      Container.get(TranslationProviderToken),
      jobs,
      store,
      { sendJob: vi.fn() } as unknown as TranslationQueueService
    );
    await service.executeProductTranslationJob(job!.id, product.id);
    expect((await jobs.findJobById(job!.id))?.status).toBe('completed');
    expect(
      (await repository.findByEntity({ entityType: 'Product', entityId: product.id, locale: 'en' })).find(
        row => row.field === 'description'
      )?.value
    ).toBe('<p>Description</p>');
    expect(llm.completion).toHaveBeenCalledTimes(2);
  });

  it('동일 token의 동시 완료도 한 번만 저장한다', async () => {
    const { product } = await seedProduct();
    const input = await attempt('Product', product.id, ['name', 'summary']);
    expect((await Promise.all([store.commit(input), store.commit(input)])).sort()).toEqual(['completed', 'lease_lost']);
    expect(await repository.findByEntity({ entityType: 'Product', entityId: product.id, locale: 'en' })).toHaveLength(
      2
    );
  });

  it('field 일부의 실제 provider 실패는 기존 영어와 provenance를 보존한다', async () => {
    const [magazine] = await db
      .insert(magazines)
      .values({
        title: '잡지',
        summary: '조건',
        slug: randomUUID(),
        backgroundImageUrl: 'https://example.com/background.png',
        authorId: 'synthetic',
      })
      .returning();
    const prior = {
      entityType: 'Magazine',
      entityId: magazine!.id,
      field: 'title',
      locale: 'en',
      value: 'Prior reviewed title',
      sourceHash: 'prior-hash',
      model: 'prior-model',
      promptVersion: 'prior-version',
    };
    await repository.upsert(prior);
    const job = await jobs.createJob({ entityType: 'Magazine', entityId: magazine!.id, fields: ['title', 'summary'] });
    const llm = {
      getConfig: vi.fn().mockResolvedValue({ model: 'provider-test' }),
      completion: vi
        .fn()
        .mockResolvedValueOnce({ content: 'Magazine' })
        .mockResolvedValueOnce({ content: 'Reviewed magazine' })
        .mockRejectedValueOnce(new Error('summary failed')),
    };
    const service = new TranslationJobService(
      { execute: vi.fn() } as unknown as GetProduct,
      new LlmTranslationProvider(llm as unknown as LlmClient),
      jobs,
      store,
      { sendJob: vi.fn() } as unknown as TranslationQueueService
    );
    await service.executeTranslationJob(job.id, { entityType: 'Magazine', entityId: magazine!.id });
    expect((await jobs.findJobById(job.id))?.status).toBe('failed');
    const rows = await repository.findByEntity({ entityType: 'Magazine', entityId: magazine!.id, locale: 'en' });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject(prior);
  });

  it('features-only 빈 목록도 bundle context로 완료하고 요청하지 않은 Product row는 쓰지 않는다', async () => {
    const { product } = await seedProduct();
    await db.delete(productFeatures).where(eq(productFeatures.productId, product.id));
    const job = await jobs.createJob({ entityType: 'Product', entityId: product.id, fields: ['features'] });
    const llm = {
      getConfig: vi.fn().mockResolvedValue({ model: 'provider-test' }),
      completion: vi.fn().mockImplementation(async (_model, messages) => {
        const json = messages[1].content.split('번역할 원본 데이터 (JSON):\n')[1].split('\n\n검토할 번역 초안:')[0];
        return {
          content: json.replaceAll('이름', 'Name').replaceAll('요약', 'Summary').replaceAll('설명', 'Description'),
        };
      }),
    };
    const service = new TranslationJobService(
      { execute: vi.fn() } as unknown as GetProduct,
      new LlmTranslationProvider(llm as unknown as LlmClient),
      jobs,
      store,
      { sendJob: vi.fn() } as unknown as TranslationQueueService
    );
    await service.executeProductTranslationJob(job.id, product.id);
    expect((await jobs.findJobById(job.id))?.status).toBe('completed');
    expect(await repository.findByEntity({ entityType: 'Product', entityId: product.id, locale: 'en' })).toEqual([]);
  });

  async function waitForReaderLock() {
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      const rows =
        await connection`SELECT 1 FROM pg_stat_activity WHERE application_name = ${`${applicationName}-reader`} AND wait_event_type = 'Lock'`;
      if (rows.length) return true;
      await yieldImmediate();
    }
    return false;
  }

  it('source mutex를 기다린 번역 commit은 선행 writer가 저장한 최신 source를 본다', async () => {
    const { product } = await seedProduct();
    const input = await attempt('Product', product.id, ['name', 'summary']);
    const locked = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const write = writerDb.transaction(async tx => {
      await lockProductSource(tx as never, product.id);
      locked.resolve();
      await release.promise;
      await tx.update(products).set({ summary: 'writer commit' }).where(eq(products.id, product.id));
    });
    await locked.promise;
    const commit = store.commit(input);
    let waiting = false;
    try {
      waiting = await waitForReaderLock();
    } finally {
      release.resolve();
    }
    await write;
    expect(waiting).toBe(true);
    expect(await commit).toBe('superseded');
  });

  // Synthetic transport only: the real Provider, codec and PostgreSQL commit run unchanged.
  const translateTransport = (model: string, mappings: ReadonlyArray<readonly [string, string]>) => ({
    getConfig: async () => ({ model }),
    completion: async (_model: string, messages: Array<{ content: string }>) => {
      const prompt = messages[1]!.content;
      const source = prompt.includes('번역할 원본 데이터 (JSON):')
        ? prompt.split('번역할 원본 데이터 (JSON):\n')[1]!.split('\n\n검토할 번역 초안:')[0]!
        : prompt.includes('[영어 번역 초안]\n')
          ? prompt.split('[영어 번역 초안]\n')[1]!
          : prompt.split('번역할 원문:\n')[1]!;
      return { content: mappings.reduce((out, [from, to]) => out.replaceAll(from, to), source) };
    },
  });

  it('bundle name/summary/features의 들여쓰기·backtick·fence 원문은 번역 영어로 전체 rows에 저장된다', async () => {
    const name = `translation_plain_${randomUUID().replaceAll('-', '')}`;
    const [product] = await db
      .insert(products)
      .values({
        name: '    들여쓰기 제품명',
        summary: '`백틱 요약` 정상 문장',
        description: '<p>설명 <code>literal-code</code> 한국어</p>',
        logoUrl: 'https://example.com/logo.png',
        slug: name,
        categoryIds: [],
      })
      .returning();
    const [feature] = await db
      .insert(productFeatures)
      .values({ productId: product!.id, name: '```펜스 기능명```', summary: '    들여쓰기 기능 요약', emoji: '🔎' })
      .returning();
    const [job] = await db.insert(translationJobs).values({ entityType: 'Product', entityId: product!.id }).returning();
    const service = new TranslationJobService(
      { execute: vi.fn() } as unknown as GetProduct,
      new LlmTranslationProvider(
        translateTransport('bundle-model', [
          ['    들여쓰기 제품명', 'Indented product name'],
          ['`백틱 요약` 정상 문장', '`Backtick summary` normal sentence'],
          ['설명', 'Description'],
          ['한국어', 'Korean'],
          ['```펜스 기능명```', '```Fenced feature name```'],
          ['    들여쓰기 기능 요약', 'Indented feature summary'],
        ]) as unknown as LlmClient
      ),
      jobs,
      store,
      { sendJob: vi.fn() } as unknown as TranslationQueueService
    );
    await service.executeProductTranslationJob(job!.id, product!.id);
    expect((await jobs.findJobById(job!.id))?.status).toBe('completed');
    const rows = await repository.findByEntity({ entityType: 'Product', entityId: product!.id, locale: 'en' });
    const featureRows = await repository.findByEntity({
      entityType: 'ProductFeature',
      entityId: feature!.id,
      locale: 'en',
    });
    expect(rows).toHaveLength(3);
    expect(featureRows).toHaveLength(2);
    expect(rows.find(row => row.field === 'name')).toMatchObject({
      value: 'Indented product name',
      sourceHash: computeSourceHash('    들여쓰기 제품명'),
      model: 'bundle-model',
      promptVersion: 'v2.1.0',
    });
    expect(rows.find(row => row.field === 'summary')).toMatchObject({
      value: '`Backtick summary` normal sentence',
      sourceHash: computeSourceHash('`백틱 요약` 정상 문장'),
    });
    // Document description keeps its real code literal while surrounding Korean is translated.
    expect(rows.find(row => row.field === 'description')).toMatchObject({
      value: '<p>Description <code>literal-code</code> Korean</p>',
      sourceHash: computeSourceHash('<p>설명 <code>literal-code</code> 한국어</p>', 'description'),
    });
    expect(featureRows.find(row => row.field === 'name')).toMatchObject({
      value: '```Fenced feature name```',
      sourceHash: computeSourceHash('```펜스 기능명```'),
    });
    expect(featureRows.find(row => row.field === 'summary')).toMatchObject({
      value: 'Indented feature summary',
      sourceHash: computeSourceHash('    들여쓰기 기능 요약'),
    });
    for (const row of [...rows, ...featureRows])
      expect(row).toMatchObject({ model: 'bundle-model', promptVersion: 'v2.1.0' });
  });

  it.each([
    ['    고정 코드\n\n설명  \n', '    고정 코드\n\nDescription  \n'],
    ['    고정 코드만  \n', '    고정 코드만  \n'],
    ['설명  \n다음 줄  ', 'Description  \n다음 줄  '],
    ['    \u00a0\n', '', '    \u00a0\n'],
    ['\t\u00a0\n', '', '\t\u00a0\n'],
  ])(
    'bundle 번역의 문서 공백을 commit하고 공개 영어로 그대로 조회한다: %j',
    async (description, expected, publicValue = expected) => {
      const { product } = await seedProduct();
      await db.update(products).set({ description }).where(eq(products.id, product.id));
      const job = await jobs.createJob({
        entityType: 'Product',
        entityId: product.id,
        fields: ['name', 'summary', 'description', 'features'],
      });
      const service = new TranslationJobService(
        { execute: vi.fn() } as unknown as GetProduct,
        new LlmTranslationProvider(
          translateTransport('whitespace-model', [
            ['이름', 'Name'],
            ['요약', 'Summary'],
            ['설명', 'Description'],
            ['기능', 'Feature'],
            ['조건', 'Condition'],
          ]) as unknown as LlmClient
        ),
        jobs,
        store,
        { sendJob: vi.fn() } as unknown as TranslationQueueService
      );
      await service.executeProductTranslationJob(job.id, product.id);
      expect((await jobs.findJobById(job.id))?.status).toBe('completed');
      const row = await repository.findOne({
        entityType: 'Product',
        entityId: product.id,
        locale: 'en',
        field: 'description',
      });
      expect(row).toMatchObject({
        value: expected,
        sourceHash: `document:v1:${createHash('sha256').update(description).digest('hex')}`,
        model: 'whitespace-model',
        promptVersion: 'v2.1.0',
      });
      const english = await new TranslationService(repository).getTranslation({
        entityType: 'Product',
        entityId: product.id,
        locale: 'en',
        field: 'description',
        koreanValue: description,
      });
      expect(english).toBe(publicValue);
      expect(() => assertDocumentStructure(description, english)).not.toThrow();
    }
  );

  const translationRowsByField = async (entityType: string, entityId: string) =>
    Object.fromEntries(
      (await repository.findByEntity({ entityType, entityId, locale: 'en' })).map(row => [row.field, row])
    );

  it.each(['single', 'bundle'] as const)(
    '%s의 이미지 alt를 실제 provider에서 번역하고 원자 저장한 뒤 공개 영어로 조회한다',
    async path => {
      const description =
        '<p>설명<img src="https://example.com/a.png" alt="편집 화면" width="42"></p>\n\n![편집 화면](https://example.com/b.png)';
      const expected =
        '<p>Description<img src="https://example.com/a.png" alt="Document editor" width="42"></p>\n\n![Document editor](https://example.com/b.png)';
      const { product } = await seedProduct();
      await db.update(products).set({ description }).where(eq(products.id, product.id));
      const fields = path === 'single' ? ['description'] : ['name', 'summary', 'description', 'features'];
      const job = await jobs.createJob({
        entityType: 'Product',
        entityId: product.id,
        fields,
      });
      const llm = translateTransport('image-alt-model', [
        ['이름', 'Name'],
        ['요약', 'Summary'],
        ['기능', 'Feature'],
        ['조건', 'Condition'],
        ['설명', 'Description'],
        ['편집 화면', 'Document editor'],
      ]);
      const service = new TranslationJobService(
        { execute: vi.fn() } as unknown as GetProduct,
        new LlmTranslationProvider(llm as unknown as LlmClient),
        jobs,
        store,
        { sendJob: vi.fn() } as unknown as TranslationQueueService
      );
      await service.executeProductTranslationJob(job.id, product.id);
      expect(await jobs.findJobById(job.id)).toMatchObject({
        status: 'completed',
        attemptCount: 1,
      });
      expect(
        await repository.findOne({
          entityType: 'Product',
          entityId: product.id,
          locale: 'en',
          field: 'description',
        })
      ).toMatchObject({
        value: expected,
        sourceHash: computeSourceHash(description, 'description'),
        model: 'image-alt-model',
        promptVersion: 'v2.1.0',
      });
      const english = await new TranslationService(repository).getTranslation({
        entityType: 'Product',
        entityId: product.id,
        locale: 'en',
        field: 'description',
        koreanValue: description,
      });
      expect(english).toBe(expected);
      expect(() => assertDocumentStructure(description, english)).not.toThrow();
    }
  );

  it('Product 단건과 ProductFeature·Magazine 일반 텍스트도 placeholder 없이 번역 row로 저장한다', async () => {
    const [product] = await db
      .insert(products)
      .values({
        name: '    들여쓰기 제품명',
        summary: '`백틱 요약` 정상 문장',
        description: '<p>설명</p>',
        logoUrl: 'https://example.com/logo.png',
        slug: randomUUID(),
        categoryIds: [],
      })
      .returning();
    const [feature] = await db
      .insert(productFeatures)
      .values({ productId: product!.id, name: '```펜스 기능명```', summary: '    들여쓰기 기능 요약', emoji: '🔎' })
      .returning();
    const [magazine] = await db
      .insert(magazines)
      .values({
        title: '    들여쓰기 잡지 제목',
        summary: '`백틱 잡지 요약`',
        content: '본문',
        slug: randomUUID(),
        backgroundImageUrl: 'https://example.com/background.png',
        authorId: 'synthetic',
      })
      .returning();
    const llm = translateTransport('single-model', [
      ['    들여쓰기 제품명', 'Indented product name'],
      ['`백틱 요약` 정상 문장', '`Backtick summary` normal sentence'],
      ['```펜스 기능명```', '```Fenced feature name```'],
      ['    들여쓰기 기능 요약', 'Indented feature summary'],
      ['    들여쓰기 잡지 제목', 'Indented magazine title'],
      ['`백틱 잡지 요약`', '`Backtick magazine summary`'],
    ]);
    const service = new TranslationJobService(
      { execute: vi.fn() } as unknown as GetProduct,
      new LlmTranslationProvider(llm as unknown as LlmClient),
      jobs,
      store,
      { sendJob: vi.fn() } as unknown as TranslationQueueService
    );
    const productJob = await jobs.createJob({
      entityType: 'Product',
      entityId: product!.id,
      fields: ['name', 'summary'],
    });
    await service.executeTranslationJob(productJob.id, { entityType: 'Product', entityId: product!.id });
    const featureJob = await jobs.createJob({
      entityType: 'ProductFeature',
      entityId: feature!.id,
      fields: ['name', 'summary'],
    });
    await service.executeTranslationJob(featureJob.id, { entityType: 'ProductFeature', entityId: feature!.id });
    const magazineJob = await jobs.createJob({
      entityType: 'Magazine',
      entityId: magazine!.id,
      fields: ['title', 'summary'],
    });
    await service.executeTranslationJob(magazineJob.id, { entityType: 'Magazine', entityId: magazine!.id });
    for (const job of [productJob, featureJob, magazineJob])
      expect((await jobs.findJobById(job.id))?.status).toBe('completed');
    const productRows = await translationRowsByField('Product', product!.id);
    const featureRows = await translationRowsByField('ProductFeature', feature!.id);
    const magazineRows = await translationRowsByField('Magazine', magazine!.id);
    expect(Object.keys(productRows).sort()).toEqual(['name', 'summary']);
    expect(Object.keys(featureRows).sort()).toEqual(['name', 'summary']);
    expect(Object.keys(magazineRows).sort()).toEqual(['summary', 'title']);
    expect(productRows['name']).toMatchObject({
      value: 'Indented product name',
      sourceHash: computeSourceHash('    들여쓰기 제품명'),
      model: 'single-model',
      promptVersion: 'v2.1.0',
    });
    expect(productRows['summary']).toMatchObject({
      value: '`Backtick summary` normal sentence',
      sourceHash: computeSourceHash('`백틱 요약` 정상 문장'),
      model: 'single-model',
      promptVersion: 'v2.1.0',
    });
    expect(featureRows['name']).toMatchObject({
      value: '```Fenced feature name```',
      sourceHash: computeSourceHash('```펜스 기능명```'),
      model: 'single-model',
      promptVersion: 'v2.1.0',
    });
    expect(featureRows['summary']).toMatchObject({
      value: 'Indented feature summary',
      sourceHash: computeSourceHash('    들여쓰기 기능 요약'),
      model: 'single-model',
      promptVersion: 'v2.1.0',
    });
    expect(magazineRows['title']).toMatchObject({
      value: 'Indented magazine title',
      sourceHash: computeSourceHash('    들여쓰기 잡지 제목'),
      model: 'single-model',
      promptVersion: 'v2.1.0',
    });
    expect(magazineRows['summary']).toMatchObject({
      value: '`Backtick magazine summary`',
      sourceHash: computeSourceHash('`백틱 잡지 요약`'),
      model: 'single-model',
      promptVersion: 'v2.1.0',
    });
  });

  const referenceSource = '[안내][] [안내] [본문][안내]\n\n[안내]: <https://example.com/guide?x=1&amp;y=2>';
  const referenceEnglish =
    '[Directions][안내] [Directions][안내] [Article][안내]\n\n[안내]: <https://example.com/guide?x=1&amp;y=2>';
  type ReferenceKind = 'bundle' | 'product' | 'magazine';
  async function referenceFixture(kind: ReferenceKind) {
    const { product, feature } = await seedProduct();
    if (kind === 'magazine') {
      const [magazine] = await db
        .insert(magazines)
        .values({
          title: '잡지',
          summary: '요약',
          content: referenceSource,
          slug: randomUUID(),
          backgroundImageUrl: 'https://example.com/background.png',
          authorId: 'synthetic',
        })
        .returning();
      return {
        entityType: 'Magazine' as const,
        entityId: magazine!.id,
        fields: ['content'],
        field: 'content',
        feature,
      };
    }
    await db.update(products).set({ description: referenceSource }).where(eq(products.id, product.id));
    return {
      entityType: 'Product' as const,
      entityId: product.id,
      fields: kind === 'bundle' ? ['name', 'summary', 'description', 'features'] : ['description'],
      field: 'description',
      feature,
    };
  }
  function referenceService(
    failure?: 'writer structure' | 'reviewer structure' | 'reviewer tokens' | 'reviewer failure'
  ) {
    const transport = translateTransport('reference-model', [
      ['안내', 'Guide draft'],
      ['본문', 'Article draft'],
      ['이름', 'Name'],
      ['요약', 'Summary'],
      ['기능', 'Feature'],
      ['조건', 'Condition'],
    ]);
    const llm = {
      getConfig: transport.getConfig,
      completion: async (model: string, messages: Array<{ content: string }>) => {
        const prompt = messages[1]!.content;
        const reviewer = prompt.includes('검토할 번역 초안:') || prompt.includes('[영어 번역 초안]');
        if (reviewer && failure === 'reviewer failure') throw new Error('reference reviewer failed');
        let { content } = await transport.completion(model, messages);
        if (reviewer) content = content.replaceAll('Guide draft', 'Directions').replaceAll('Article draft', 'Article');
        if (failure === (reviewer ? 'reviewer structure' : 'writer structure'))
          content = content.replace(reviewer ? 'Directions' : 'Guide draft', '**Broken**');
        if (reviewer && failure === 'reviewer tokens') content = content.replace(/⟦HTML_[^⟧]*⟧/, '');
        return { content };
      },
    };
    return new TranslationJobService(
      { execute: vi.fn() } as unknown as GetProduct,
      new LlmTranslationProvider(llm as unknown as LlmClient),
      jobs,
      store,
      { sendJob: vi.fn() } as unknown as TranslationQueueService
    );
  }

  it.each(['bundle', 'product', 'magazine'] as const)(
    '%s의 실제 Provider/codec 참조 번역은 영어·실제 source hash·전체 rows/completed로 원자 저장한다',
    async kind => {
      const fixture = await referenceFixture(kind);
      const snapshot = await store.read(fixture);
      const job = await jobs.createJob(fixture);
      const remote = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Remote translation forbidden'));
      try {
        await referenceService().executeTranslationJob(job.id, fixture);
        expect(remote).not.toHaveBeenCalled();
      } finally {
        remote.mockRestore();
      }
      expect(await jobs.findJobById(job.id)).toMatchObject({
        status: 'completed',
        attemptCount: 1,
        sourceHash: snapshot.sourceHash,
        model: 'reference-model',
        promptVersion: 'v2.1.0',
      });
      const rows = await repository.findByEntity({ ...fixture, locale: 'en' });
      expect(rows).toHaveLength(kind === 'bundle' ? 3 : 1);
      expect(rows.find(row => row.field === fixture.field)).toMatchObject({
        value: referenceEnglish,
        sourceHash: `document:v1:${createHash('sha256').update(referenceSource).digest('hex')}`,
        model: 'reference-model',
        promptVersion: 'v2.1.0',
      });
      if (kind === 'bundle') {
        expect(rows.find(row => row.field === 'name')).toMatchObject({
          value: 'Name',
          sourceHash: computeSourceHash('이름'),
        });
        expect(rows.find(row => row.field === 'summary')).toMatchObject({
          value: 'Summary',
          sourceHash: computeSourceHash('요약'),
        });
        const featureRows = await repository.findByEntity({
          entityType: 'ProductFeature',
          entityId: fixture.feature.id,
          locale: 'en',
        });
        expect(featureRows).toHaveLength(2);
        expect(featureRows.find(row => row.field === 'name')).toMatchObject({
          value: 'Feature',
          sourceHash: computeSourceHash('기능'),
        });
        expect(featureRows.find(row => row.field === 'summary')).toMatchObject({
          value: 'Condition',
          sourceHash: computeSourceHash('조건'),
        });
        for (const row of [...rows, ...featureRows])
          expect(row).toMatchObject({ model: 'reference-model', promptVersion: 'v2.1.0' });
      }
    }
  );

  it.each([
    ['bundle', 'writer structure'],
    ['bundle', 'reviewer tokens'],
    ['product', 'reviewer structure'],
    ['magazine', 'reviewer failure'],
  ] as const)('%s %s 실패는 모든 기존 영어/provenance와 과거 completed job을 보존한다', async (kind, failure) => {
    const fixture = await referenceFixture(kind);
    const priorJob = await jobs.createJob(fixture);
    await referenceService().executeTranslationJob(priorJob.id, fixture);
    const prior = await repository.findByEntity({ ...fixture, locale: 'en' });
    const priorFeatureRows = await repository.findByEntity({
      entityType: 'ProductFeature',
      entityId: fixture.feature.id,
      locale: 'en',
    });
    const completed = await jobs.findJobById(priorJob.id);
    expect(completed?.status).toBe('completed');
    expect(prior.find(row => row.field === fixture.field)?.value).toBe(referenceEnglish);
    const changed = referenceSource.replace('/guide?', '/updated?');
    if (kind === 'magazine')
      await db.update(magazines).set({ content: changed }).where(eq(magazines.id, fixture.entityId));
    else await db.update(products).set({ description: changed }).where(eq(products.id, fixture.entityId));
    const job = await jobs.createJob(fixture);
    const attempts = failure === 'reviewer failure' ? 1 : JOB_MAX_ATTEMPTS;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      await db
        .update(translationJobs)
        .set({ runNotBefore: new Date(0) })
        .where(eq(translationJobs.id, job.id));
      await referenceService(failure).executeTranslationJob(job.id, fixture);
      expect((await jobs.findJobById(job.id))?.status).toBe(attempt < attempts ? 'pending' : 'failed');
    }
    expect(await repository.findByEntity({ ...fixture, locale: 'en' })).toEqual(prior);
    expect(
      await repository.findByEntity({
        entityType: 'ProductFeature',
        entityId: fixture.feature.id,
        locale: 'en',
      })
    ).toEqual(priorFeatureRows);
    expect(await jobs.findJobById(priorJob.id)).toEqual(completed);
  });

  it('일반 텍스트 번역 실패는 기존 영어와 provenance를 보존한다', async () => {
    const { feature } = await seedProduct();
    const prior = {
      entityType: 'ProductFeature',
      entityId: feature.id,
      field: 'name',
      locale: 'en',
      value: 'Prior reviewed feature name',
      sourceHash: 'prior-hash',
      model: 'prior-model',
      promptVersion: 'prior-version',
    };
    await repository.upsert(prior);
    await writerDb
      .update(productFeatures)
      .set({ name: '`백틱 기능명`', summary: '    들여쓰기 기능 요약' })
      .where(eq(productFeatures.id, feature.id));
    const job = await jobs.createJob({
      entityType: 'ProductFeature',
      entityId: feature.id,
      fields: ['name', 'summary'],
    });
    const llm = {
      getConfig: vi.fn().mockResolvedValue({ model: 'plain-failure-model' }),
      completion: vi
        .fn()
        .mockResolvedValueOnce({ content: '`Backtick feature name`' })
        .mockRejectedValueOnce(new Error('summary failed')),
    };
    const service = new TranslationJobService(
      { execute: vi.fn() } as unknown as GetProduct,
      new LlmTranslationProvider(llm as unknown as LlmClient),
      jobs,
      store,
      { sendJob: vi.fn() } as unknown as TranslationQueueService
    );
    await service.executeTranslationJob(job.id, { entityType: 'ProductFeature', entityId: feature.id });
    expect((await jobs.findJobById(job.id))?.status).toBe('failed');
    const rows = await repository.findByEntity({ entityType: 'ProductFeature', entityId: feature.id, locale: 'en' });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject(prior);
  });
});
