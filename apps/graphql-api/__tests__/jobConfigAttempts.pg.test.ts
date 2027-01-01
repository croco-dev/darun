import 'reflect-metadata';
import { ApolloServer } from '@apollo/server';
import {
  ApplyProductDescriptionCandidate,
  GenerateProductDescriptionCandidate,
  GetProduct,
  CategoryRepositoryToken,
  ProductResearchJobRepositoryToken,
} from '@darun/products-domain';
import {
  ProductDescriptionJobService,
  ProductResearchQueueService,
  ProductResearchService,
} from '@darun/products-service';
import {
  PostgresqlLlmSettingRepository,
  PostgresqlTranslationJobRepository,
  LlmTranslationProvider,
} from '@darun/translation-datasource';
import { LlmSettingService, TranslationJobService } from '@darun/translation-service';
import {
  AuthRole,
  createAuthChecker,
  createServer as createApolloServer,
  type GraphQLContext,
} from '@darun/utils-apollo-server';
import type * as UtilsLlm from '@darun/utils-llm';
import { LlmClient, LLM_DEFAULT_KEY_REJECTION_MESSAGE, RetryableError } from '@darun/utils-llm';
import type { Context, SQSEvent, SQSHandler } from 'aws-lambda';
import { eq } from 'drizzle-orm';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import type * as GraphQL from 'graphql';
import { APIConnectionError, APIError } from 'openai/error';
import postgres, { type Sql } from 'postgres';
import { buildSchemaSync } from 'type-graphql';
import { Container } from 'typedi';
import type { MockInstance } from 'vitest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { productContentHistory } from '../../../libs/products/datasource/src/entities/ProductContentHistorySchema';
import { productDescriptionJobs } from '../../../libs/products/datasource/src/entities/ProductDescriptionJobSchema';
import { productFlows } from '../../../libs/products/datasource/src/entities/ProductFlowsSchema';
import { productLinks } from '../../../libs/products/datasource/src/entities/ProductLinksSchema';
import { productResearchJobs } from '../../../libs/products/datasource/src/entities/ProductResearchJobSchema';
import { products } from '../../../libs/products/datasource/src/entities/ProductSchema';
import { productScreenshots } from '../../../libs/products/datasource/src/entities/ProductScreenshotsSchema';
import { PostgresqlProductDescriptionApplyStore } from '../../../libs/products/datasource/src/repositories/PostgresqlProductDescriptionApplyStore';
import { PostgresqlProductDescriptionEvidenceAssembler } from '../../../libs/products/datasource/src/repositories/PostgresqlProductDescriptionEvidenceAssembler';
import { PostgresqlProductDescriptionJobRepository } from '../../../libs/products/datasource/src/repositories/PostgresqlProductDescriptionJobRepository';
import { PostgresqlProductRepository } from '../../../libs/products/datasource/src/repositories/PostgresqlProductRepository';
import { PostgresqlProductResearchJobRepository } from '../../../libs/products/datasource/src/repositories/PostgresqlProductResearchJobRepository';
import { ProductDescriptionGeneratorImpl } from '../../../libs/products/datasource/src/services/ProductDescriptionGeneratorImpl';
import { ProductMutationResolver } from '../../../libs/products/feature/src/Product.mutation.resolver';
import { ProductDescriptionMutationResolver } from '../../../libs/products/feature/src/ProductDescription.mutation.resolver';
import { ProductDescriptionQueryResolver } from '../../../libs/products/feature/src/ProductDescription.query.resolver';
import {
  ProductResearchMutationResolver,
  ProductResearchQueryResolver,
} from '../../../libs/products/feature/src/ProductResearch.resolver';
import { formatServerError } from '../../../libs/shared/utils-apollo-server/src/libs/createServer/formatError';
import { translationJobs } from '../../../libs/translation/datasource/src/entities/TranslationJobSchema';
import { translations } from '../../../libs/translation/datasource/src/entities/TranslationSchema';
import { TranslationMutationResolver } from '../../../libs/translation/feature/src/Translation.mutation.resolver';
import { TranslationQueryResolver } from '../../../libs/translation/feature/src/Translation.query.resolver';
import { PostgresqlProductContentSync } from '../src/adapters/PostgresqlProductContentSync';
import { PostgresqlTranslationSourceStore } from '../src/adapters/PostgresqlTranslationSourceStore';

const transport = vi.hoisted(() => ({
  create: vi.fn(),
  search: vi.fn(),
  fetch: vi.fn(),
  realBrave: false,
  constructors: vi.fn(),
}));
vi.mock('../src/config', () => ({}));
vi.mock('../src/config/database', () => ({
  createPostgresConnection: () => {},
}));
vi.mock('openai', () => ({
  default: class {
    constructor(options: unknown) {
      transport.constructors(options);
    }
    chat = { completions: { create: transport.create } };
  },
}));
vi.mock('@darun/utils-llm', async importOriginal => {
  const actual = await importOriginal<typeof UtilsLlm>();
  return {
    ...actual,
    BraveSearchClient: class {
      constructor(keyProvider?: ConstructorParameters<typeof actual.BraveSearchClient>[0]) {
        if (transport.realBrave) return new actual.BraveSearchClient(keyProvider);
      }
      search = transport.search;
    },
  };
});
import { handler as descriptionWorker } from '../src/functions/product-description-worker';
import { handler as researchWorker } from '../src/functions/product-research-worker';
import { handler as translationWorker } from '../src/functions/translation-worker';

const { graphql, isObjectType } = createRequire(`${process.cwd()}/package.json`)('graphql') as typeof GraphQL;
const databaseUrl = process.env['JOB_CONFIG_ATTEMPTS_TEST_DATABASE_URL'];
const suite = databaseUrl ? describe : describe.skip;
const schedulingFields = 'dispatchStatus runNotBefore nextDispatchAt retryOfJobId';

suite('Claimed configuration attempts in dedicated PostgreSQL', () => {
  let connection: Sql;
  let db: PostgresJsDatabase;
  let client: LlmClient;
  let settings: PostgresqlLlmSettingRepository;
  let description: PostgresqlProductDescriptionJobRepository;
  let research: PostgresqlProductResearchJobRepository;
  let translation: PostgresqlTranslationJobRepository;
  let descriptionService: ProductDescriptionJobService;
  let translationService: TranslationJobService;
  let settingsRead: MockInstance<PostgresqlLlmSettingRepository['findSetting']>;
  let product: typeof products.$inferSelect;
  const originalKey = process.env['OPEN_ROUTER_API_KEY'];
  const originalBraveKey = process.env['BRAVE_API_KEY'];

  beforeAll(async () => {
    const url = new URL(databaseUrl!);
    if (url.hostname !== '127.0.0.1' || url.pathname !== '/darun_job_config_attempts')
      throw new Error('Only dedicated local darun_job_config_attempts is allowed');
    connection = postgres(databaseUrl!, { max: 6, prepare: false });
    db = drizzle(connection);
    await migrate(db, {
      migrationsFolder: resolve(process.cwd(), 'scripts/migrations'),
    });
    settings = new PostgresqlLlmSettingRepository(db as never);
    settingsRead = vi.spyOn(settings, 'findSetting');
    const settingService = new LlmSettingService(settings);
    client = new LlmClient(settingService);
    description = new PostgresqlProductDescriptionJobRepository(db as never);
    research = new PostgresqlProductResearchJobRepository(db as never);
    translation = new PostgresqlTranslationJobRepository(db as never);
    const sourceStore = new PostgresqlTranslationSourceStore(db as never);
    const getProduct = new GetProduct(new PostgresqlProductRepository(db as never));
    descriptionService = new ProductDescriptionJobService(
      getProduct,
      new GenerateProductDescriptionCandidate(
        new PostgresqlProductDescriptionEvidenceAssembler(db as never),
        new ProductDescriptionGeneratorImpl(client)
      ),
      description,
      { sendJob: async () => true } as never
    );
    translationService = new TranslationJobService(
      getProduct,
      new LlmTranslationProvider(client),
      translation,
      sourceStore,
      { sendJob: async () => true } as never
    );
    Container.set(LlmClient, client);
    Container.set(LlmSettingService, settingService);
    Container.set(ProductDescriptionJobService, descriptionService);
    Container.set(TranslationJobService, translationService);
    Container.set(
      ProductResearchService,
      new ProductResearchService(research, {
        findAll: async () => [],
      } as never)
    );
    Container.set(ProductResearchJobRepositoryToken, research);
    Container.set(CategoryRepositoryToken, { findAll: async () => [] });
    // Reconciliation is real PostgreSQL; these standalone jobs have no sync intent owner.
    const sync = new PostgresqlProductContentSync(db as never, {} as never, {} as never);
    Container.set(PostgresqlProductContentSync, sync);
    Container.set(
      ProductDescriptionQueryResolver,
      new ProductDescriptionQueryResolver(descriptionService, sync, getProduct)
    );
    Container.set(ProductDescriptionMutationResolver, new ProductDescriptionMutationResolver(descriptionService));
    Container.set(TranslationQueryResolver, new TranslationQueryResolver(translationService, {} as never, sourceStore));
    Container.set(TranslationMutationResolver, new TranslationMutationResolver(translationService));
    Container.set(
      ProductMutationResolver,
      new ProductMutationResolver(
        undefined as never,
        undefined as never,
        undefined as never,
        undefined as never,
        getProduct,
        undefined as never,
        undefined as never,
        undefined as never,
        undefined as never,
        undefined as never,
        undefined as never,
        undefined as never,
        undefined as never,
        undefined as never,
        undefined as never,
        undefined as never,
        undefined as never,
        undefined as never,
        new ApplyProductDescriptionCandidate(new PostgresqlProductDescriptionApplyStore(db as never)),
        descriptionService
      )
    );
    process.env['OPEN_ROUTER_API_KEY'] = 'synthetic-environment-key';
  }, 30_000);
  beforeEach(async () => {
    transport.realBrave = false;
    transport.fetch.mockReset().mockImplementation(() => {
      throw new Error('Unexpected unconfigured synthetic search transport');
    });
    vi.stubGlobal('fetch', transport.fetch);
    process.env['BRAVE_API_KEY'] = 'synthetic-environment-brave-key';
    transport.create.mockReset();
    transport.constructors.mockClear();
    transport.search.mockReset().mockResolvedValue({
      ok: true,
      results: [
        {
          title: 'Synthetic product',
          url: 'https://example.test/about',
          description: 'Synthetic product provides reviewed notes.',
          extraSnippets: [],
        },
      ],
    });
    settingsRead.mockClear();
    await settings.updateSetting(current => ({
      thinkingLevel: current?.thinkingLevel ?? null,
      endpoint: 'https://synthetic-provider.test/v1',
      apiKey: 'synthetic-provider-key',
      model: 'model-before',
      braveApiKey: 'synthetic-stored-brave-key',
    }));
    settingsRead.mockClear();
    [product] = (await db
      .insert(products)
      .values({
        name: '합성 제품',
        summary: '합성 요약',
        description: '<p>원문</p>',
        slug: randomUUID(),
        logoUrl: 'https://example.test/logo.png',
        categoryIds: [],
      })
      .returning()) as [typeof product];
  });
  afterAll(async () => {
    Container.reset();
    if (originalKey === undefined) delete process.env['OPEN_ROUTER_API_KEY'];
    else process.env['OPEN_ROUTER_API_KEY'] = originalKey;
    if (originalBraveKey === undefined) delete process.env['BRAVE_API_KEY'];
    else process.env['BRAVE_API_KEY'] = originalBraveKey;
    vi.unstubAllGlobals();
    await connection?.end({ timeout: 5 });
  });

  async function deliver(worker: SQSHandler, payload: object | string, remainingMs = 300_000) {
    await worker(
      {
        Records: [{ messageId: randomUUID(), body: typeof payload === 'string' ? payload : JSON.stringify(payload) }],
      } as SQSEvent,
      { getRemainingTimeInMillis: () => remainingMs } as Context,
      () => {}
    );
  }
  async function create(kind: 'description' | 'translation' | 'research') {
    if (kind === 'description') {
      const job = await description.createJob({ productId: product.id });
      return {
        id: job.id,
        worker: descriptionWorker,
        payload: { jobId: job.id, productId: product.id },
        read: () => description.findJobById(job.id),
        table: productDescriptionJobs,
      };
    }
    if (kind === 'translation') {
      const job = await translation.createJob({
        entityType: 'Product',
        entityId: product.id,
        fields: ['name'],
      });
      return {
        id: job.id,
        worker: translationWorker,
        payload: { jobId: job.id, entityType: 'Product', entityId: product.id },
        read: () => translation.findJobById(job.id),
        table: translationJobs,
      };
    }
    const job = await research.createPendingJob({
      requestKey: randomUUID(),
      officialUrl: 'https://example.test/',
    });
    return {
      id: job.id,
      worker: researchWorker,
      payload: { jobId: job.id },
      read: () => research.findById(job.id),
      table: productResearchJobs,
    };
  }

  it('관리자 조사 이력은 요약만 조회하고 같은 시각과 마이크로초 경계를 순서대로 이어 읽는다', async () => {
    const prefix = randomUUID();
    const queries: string[] = [];
    const reader = new PostgresqlProductResearchJobRepository(
      drizzle(connection, {
        logger: { logQuery: query => queries.push(query) },
      })
    );
    const server = new ApolloServer<GraphQLContext>({
      schema: buildSchemaSync({
        resolvers: [ProductResearchQueryResolver],
        authChecker: createAuthChecker(),
        container: { get: () => new ProductResearchQueryResolver(reader) },
        skipCheck: true,
      }),
      formatError: (formatted, error) => formatServerError(formatted, error, false),
    });
    const insert = (number: number, status: string, time: string) => connection`
      insert into product_research_jobs (id, request_key, official_url, status, created_at, result_json)
      values (${prefix + number}, ${prefix + number}, ${`https://example.test/${number}`}, ${status},
        ${time}::timestamp, 'stored result body')
    `;
    function authContext(roles: AuthRole[], signedIn: boolean) {
      return {
        requestId: 'research-history',
        getUserId: async () => (signedIn ? 'fixture-user' : undefined),
        getUserIdOrThrow: async () => 'fixture-user',
        getRoles: async () => roles,
      };
    }
    async function execute(variables: { first: number; after?: string }, roles = [AuthRole.Admin], signedIn = true) {
      const result = await server.executeOperation<{
        adminProductResearchJobs: {
          jobs: {
            id: string;
            status: string;
            officialUrl: string;
            createdAt: string;
          }[];
          nextCursor: string | null;
        };
      }>(
        {
          query: `query($first: Int!, $after: String) {
            adminProductResearchJobs(first: $first, after: $after) {
              jobs { id officialUrl status createdAt }
              nextCursor
            }
          }`,
          variables,
        },
        { contextValue: authContext(roles, signedIn) }
      );
      if (result.body.kind !== 'single') throw new Error('Expected one GraphQL response');
      return result.body.singleResult;
    }

    const originalSecret = process.env['CURSOR_SIGNATURE_SECRET'];
    process.env['CURSOR_SIGNATURE_SECRET'] = 'research-history-fixture';
    try {
      await insert(8, 'pending', '2099-01-01 00:00:00.000001');
      await insert(2, 'failed', '2099-01-01 00:00:00.000002');
      await insert(3, 'completed', '2099-01-01 00:00:00.000002');
      await insert(4, 'in_progress', '2099-01-01 00:00:00.000002');
      const first = await execute({ first: 2 });
      expect(first.errors).toBeUndefined();
      const firstPage = first.data!.adminProductResearchJobs;
      expect(firstPage.jobs).toEqual([
        {
          id: prefix + 4,
          officialUrl: 'https://example.test/4',
          status: 'in_progress',
          createdAt: '2099-01-01T00:00:00.000Z',
        },
        {
          id: prefix + 3,
          officialUrl: 'https://example.test/3',
          status: 'completed',
          createdAt: '2099-01-01T00:00:00.000Z',
        },
      ]);
      expect(firstPage.nextCursor).toEqual(expect.any(String));

      await insert(5, 'pending', '2099-01-01 00:00:00.000003');
      const second = await execute({ first: 2, after: firstPage.nextCursor! });
      expect(second.errors).toBeUndefined();
      expect(second.data!.adminProductResearchJobs.jobs.map(job => [job.id, job.status])).toEqual([
        [prefix + 2, 'failed'],
        [prefix + 8, 'pending'],
      ]);
      expect(queries).toHaveLength(2);
      for (const query of queries) expect(query).not.toMatch(/"result_json"|"reviewed_input"|"request_key"/);

      queries.length = 0;
      const denied = await execute({ first: 2 }, []);
      expect(denied.errors?.[0].extensions?.code).toBe('UNAUTHORIZED');
      const anonymous = await execute({ first: 2 }, [], false);
      expect(anonymous.errors?.[0].extensions?.code).toBe('UNAUTHORIZED');
      const detail = await server.executeOperation(
        { query: 'query($id: String!) { productResearchJob(id: $id) { id } }', variables: { id: prefix + 4 } },
        { contextValue: authContext([], true) }
      );
      if (detail.body.kind !== 'single') throw new Error('Expected one GraphQL response');
      expect(detail.body.singleResult.errors?.[0].extensions?.code).toBe('UNAUTHORIZED');
      for (const variables of [{ first: 0 }, { first: 51 }, { first: 2, after: 'tampered' }]) {
        const invalid = await execute(variables);
        expect(invalid.errors?.[0].extensions?.code).toBe('product/invalid-args');
      }
      expect(queries).toEqual([]);
    } finally {
      if (originalSecret === undefined) delete process.env['CURSOR_SIGNATURE_SECRET'];
      else process.env['CURSOR_SIGNATURE_SECRET'] = originalSecret;
      await connection`delete from product_research_jobs where id like ${prefix + '%'}`;
      await server.stop();
    }
  });

  it('리서치 작업 행이 없는 메시지는 SQS 처리 실패로 반환한다', async () => {
    await expect(deliver(researchWorker, { jobId: randomUUID() })).rejects.toThrow('Research queue identity mismatch');
    expect(transport.search).not.toHaveBeenCalled();
    expect(transport.create).not.toHaveBeenCalled();
  });

  async function insertSupplementParent() {
    const [parent] = await db
      .insert(productResearchJobs)
      .values({
        requestKey: randomUUID(),
        officialUrl: 'https://example.test/',
        status: 'completed',
        sourceSnapshotHash: 'parent-snapshot',
        resultJson: JSON.stringify({ version: 1, sources: [], sourceSnapshotHash: 'parent-snapshot' }),
      })
      .returning();
    return parent!;
  }

  async function requestSupplement(parentJobId: string, question: string) {
    const queueUrl = 'https://sqs.ap-northeast-2.amazonaws.com/000000000000/synthetic-product-research';
    const send = vi.fn(async (_command: { input: { QueueUrl: string; MessageBody: string } }) => ({}));
    const queue = Object.assign(new ProductResearchQueueService(), { getClient: () => ({ send }) });
    const resolver = new ProductResearchMutationResolver(
      research,
      Container.get(CategoryRepositoryToken),
      undefined as never,
      Container.get(ProductResearchService),
      undefined as never,
      queue,
      client,
      Container.get(LlmSettingService)
    );
    const queryResolver = new ProductResearchQueryResolver(research);
    const server = new ApolloServer<GraphQLContext>({
      schema: buildSchemaSync({
        resolvers: [ProductResearchMutationResolver, ProductResearchQueryResolver],
        authChecker: createAuthChecker(),
        container: { get: target => (target === ProductResearchMutationResolver ? resolver : queryResolver) },
      }),
      formatError: (formatted, error) => formatServerError(formatted, error, false),
    });
    const originalQueueUrl = process.env['PRODUCT_RESEARCH_QUEUE_URL'];
    process.env['PRODUCT_RESEARCH_QUEUE_URL'] = queueUrl;
    try {
      const response = await server.executeOperation<{ requestProductResearchSupplement: { id: string } }>(
        {
          query: `mutation($input: RequestProductResearchSupplementInput!) {
            requestProductResearchSupplement(input: $input) { id }
          }`,
          variables: { input: { parentJobId, requestId: randomUUID(), question } },
        },
        {
          contextValue: {
            requestId: 'research-supplement',
            getUserId: async () => 'fixture-user',
            getUserIdOrThrow: async () => 'fixture-user',
            getRoles: async () => [AuthRole.Admin],
          },
        }
      );
      if (response.body.kind !== 'single') throw new Error('Expected one GraphQL response');
      expect(response.body.singleResult.errors).toBeUndefined();
      const id = response.body.singleResult.data!.requestProductResearchSupplement.id;
      expect(send).toHaveBeenCalledOnce();
      const { QueueUrl, MessageBody } = send.mock.calls[0]![0].input;
      expect(QueueUrl).toBe(queueUrl);
      expect(JSON.parse(MessageBody)).toEqual({ jobId: id });
      return { id, messageBody: MessageBody };
    } finally {
      if (originalQueueUrl === undefined) delete process.env['PRODUCT_RESEARCH_QUEUE_URL'];
      else process.env['PRODUCT_RESEARCH_QUEUE_URL'] = originalQueueUrl;
      await server.stop();
    }
  }

  it('GraphQL 보충 요청의 큐 메시지를 처리하고 재배달에서 검색과 인용을 보존한다', async ({ onTestFinished }) => {
    Container.set(LlmClient, new LlmClient(Container.get(LlmSettingService)));
    onTestFinished(() => {
      Container.set(LlmClient, client);
    });
    const parent = await insertSupplementParent();
    const question = `모바일 기능 지원 범위 ${'가'.repeat(450)} iOS 17에서만 가능한가요?`;
    const job = await requestSupplement(parent.id, question);
    transport.realBrave = true;
    const excerpt = '이 기능은 iOS 17에서만 제공됩니다.';
    transport.fetch.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            web: {
              results: [
                {
                  title: '합성 모바일 기능 안내',
                  url: 'https://example.test/docs//',
                  description: '가'.repeat(699) + '\uD83D',
                  extra_snippets: [excerpt],
                },
              ],
            },
          })
        )
    );
    transport.create.mockRejectedValue(new APIConnectionError({ message: 'synthetic retryable connection failure' }));

    await deliver(researchWorker, job.messageBody);
    expect(await research.findById(job.id)).toMatchObject({
      status: 'pending',
      attemptCount: 1,
      supplement: { result: null, searches: [expect.any(Array), expect.any(Array)] },
    });
    const queries = transport.fetch.mock.calls.map(([url]) => new URL(String(url)).searchParams.get('q')!);
    expect(queries).toHaveLength(2);
    expect(transport.fetch.mock.calls.map(([url]) => new URL(String(url)).searchParams.get('count'))).toEqual([
      '3',
      '2',
    ]);
    expect(queries[0]).toContain('모바일 기능 지원 범위');
    expect(queries[1]).toContain('iOS 17에서만 가능한가요?');
    expect(queries.every(query => query.length <= 400)).toBe(true);

    await db
      .update(productResearchJobs)
      .set({ runNotBefore: new Date(0), nextDispatchAt: new Date(0) })
      .where(eq(productResearchJobs.id, job.id));
    expect(await research.findRecoverableJobs({ now: new Date() })).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: job.id })])
    );
    transport.create.mockReset().mockResolvedValue({
      choices: [
        {
          message: {
            role: 'assistant',
            content: JSON.stringify({
              answer: excerpt,
              unresolvedReason: null,
              anchors: [{ sourceId: 's1', excerpt }],
              passageAssessments: [
                { sourceId: 's1', passageIndex: 0, assessment: 'INSUFFICIENT' },
                { sourceId: 's1', passageIndex: 1, assessment: 'SUPPORTS' },
              ],
            }),
          },
          finish_reason: 'stop',
        },
      ],
    });
    await deliver(researchWorker, job.messageBody);
    expect(transport.fetch).toHaveBeenCalledTimes(2);
    expect(transport.create.mock.calls[0]?.[0].response_format).toMatchObject({
      json_schema: {
        name: 'product_research_supplement',
        schema: { required: expect.arrayContaining(['passageAssessments']) },
      },
    });
    expect(await research.findById(job.id)).toMatchObject({
      status: 'completed',
      attemptCount: 2,
      supplement: {
        parentSourceSnapshotHash: parent.sourceSnapshotHash,
        searches: [],
        result: { answer: excerpt, sources: [{ url: 'https://example.test/docs/', snippet: '가'.repeat(699) + '�' }] },
      },
    });
    expect((await db.select().from(productResearchJobs).where(eq(productResearchJobs.id, parent.id)))[0]).toEqual(
      parent
    );
  }, 15_000);

  it('검색 응답 저장 중 중단된 보충 작업은 재배달되어도 이미 사용한 검색 슬롯을 재호출하지 않는다', async () => {
    const parent = await insertSupplementParent();
    const job = await requestSupplement(parent.id, 'iOS에서도 이 기능을 쓸 수 있나요?');
    const saveSearches = research.saveSupplementSearches.bind(research);
    const interrupted = vi.spyOn(research, 'saveSupplementSearches').mockImplementation(async input => {
      if (input.searches[0]) throw new DOMException('synthetic worker interruption before response save', 'AbortError');
      return saveSearches(input);
    });
    try {
      await deliver(researchWorker, job.messageBody);
    } finally {
      interrupted.mockRestore();
    }
    expect(transport.search.mock.calls.map(call => call[1])).toEqual([3]);
    expect(await research.findById(job.id)).toMatchObject({
      status: 'in_progress',
      attemptCount: 1,
      supplement: { result: null, searches: [null] },
    });

    await db
      .update(productResearchJobs)
      .set({ leaseUntil: new Date(0) })
      .where(eq(productResearchJobs.id, job.id));
    await deliver(researchWorker, job.messageBody);

    expect(transport.search.mock.calls.map(call => call[1])).toEqual([3, 2]);
    expect(transport.create).not.toHaveBeenCalled();
    expect(await research.findById(job.id)).toMatchObject({
      status: 'completed',
      attemptCount: 2,
      supplement: { result: { answer: null, unresolvedReason: '일부 검색에 실패해 답변을 확인할 수 없습니다.' } },
    });
  });

  it('Brave 응답에서 발췌가 잘리면 워커가 보충 답변을 미확인으로 저장한다', async () => {
    const parent = await insertSupplementParent();
    const job = await requestSupplement(parent.id, 'iOS에서도 이 기능을 쓸 수 있나요?');
    transport.realBrave = true;
    const excerpt = '이 기능은 iOS에서도 사용할 수 있습니다.';
    const longExcerpt = `${'가'.repeat(700)} 다만 이 기능은 데스크톱에서만 지원합니다.`;
    transport.fetch.mockImplementation(async () =>
      Response.json({
        web: {
          results: [
            {
              title: '지원 환경',
              url: 'https://example.test/docs',
              description: excerpt,
              extra_snippets: [longExcerpt],
            },
          ],
        },
      })
    );

    await deliver(researchWorker, job.messageBody);

    expect(transport.fetch).toHaveBeenCalledTimes(2);
    expect(transport.create).not.toHaveBeenCalled();
    expect(await research.findById(job.id)).toMatchObject({
      status: 'completed',
      supplement: {
        result: {
          answer: null,
          anchors: [],
          unresolvedReason: '같은 출처에서 찾은 발췌를 모두 검토할 수 없습니다.',
          sources: [{ snippet: excerpt, extraSnippets: ['가'.repeat(700)] }],
        },
      },
    });
  });

  describe('실제 worker의 인용문 교정과 저장 경계', () => {
    beforeEach(() => {
      Container.set(LlmClient, new LlmClient(Container.get(LlmSettingService)));
    });
    afterEach(() => {
      Container.set(LlmClient, client);
    });

    function draftPayload() {
      const anchor = {
        sourceId: 's1',
        excerpt: 'Synthetic product provides reviewed notes.',
      };
      return {
        name: 'Synthetic product',
        nameAnchors: [anchor],
        summary: null,
        summaryAnchors: [],
        categoryCandidates: [],
        features: Array.from({ length: 5 }, (_, index) => ({
          name: `기능 ${index + 1}`,
          summary: `검토 메모 ${index + 1}`,
          emoji: '✨',
          anchors: [anchor],
          scopeAnchors: [],
          sourceComparisons: [],
        })),
        tags: [],
        companyCandidate: {
          name: 'Synthetic company',
          website: null,
          anchors: [anchor],
        },
        alternativeCandidates: [],
        suggestedSlug: 'synthetic-product',
        warnings: [],
      };
    }
    function response(payload: ReturnType<typeof draftPayload>) {
      return {
        choices: [
          {
            message: { role: 'assistant', content: JSON.stringify(payload) },
            finish_reason: 'stop',
          },
        ],
      };
    }
    function invalidPayload() {
      const payload = draftPayload();
      payload.companyCandidate.anchors = [{ sourceId: 's1', excerpt: '인용할 수 없는 회사 설명' }];
      return payload;
    }

    it.each(['companyCandidate.anchors', 'features[4].anchors'])(
      '%s 교정 결과와 출처를 저장하고 기존 관리자 GraphQL 조회로 반환한다',
      async field => {
        const fixture = await create('research');
        const invalid = field === 'companyCandidate.anchors' ? invalidPayload() : draftPayload();
        if (field === 'features[4].anchors')
          invalid.features[4]!.anchors = [{ sourceId: 's1', excerpt: '인용할 수 없는 다섯 번째 기능' }];
        transport.create.mockResolvedValueOnce(response(invalid)).mockResolvedValue(response(draftPayload()));

        await deliver(researchWorker, fixture.payload);

        const completed = await research.findById(fixture.id);
        expect(completed).toMatchObject({
          status: 'completed',
          attemptCount: 1,
          errorCode: null,
        });
        expect(transport.create).toHaveBeenCalledTimes(2);
        expect(transport.search).toHaveBeenCalledTimes(5);
        Container.set(ProductResearchQueryResolver, new ProductResearchQueryResolver(research));
        const schema = buildSchemaSync({
          resolvers: [ProductResearchQueryResolver],
          container: Container,
          authChecker: () => true,
        });
        const queried = await graphql({
          schema,
          source: `query($id: String!) {
            productResearchJob(id: $id) {
              status result {
                name { value anchors { sourceId excerpt } }
                features { name anchors { sourceId excerpt productScope } }
                companyCandidate { name anchors { sourceId excerpt } }
                sources { id url snippet }
              }
            }
          }`,
          variableValues: { id: fixture.id },
        });
        expect(queried.errors).toBeUndefined();
        expect(queried.data?.['productResearchJob']).toEqual({
          status: 'completed',
          result: {
            name: {
              value: 'Synthetic product',
              anchors: draftPayload().nameAnchors,
            },
            features: draftPayload().features.map(({ name, anchors }) => ({
              name,
              anchors: anchors.map(anchor => ({ ...anchor, productScope: 'UNCONFIRMED' })),
            })),
            companyCandidate: {
              name: 'Synthetic company',
              anchors: draftPayload().companyCandidate.anchors,
            },
            sources: [
              {
                id: 's1',
                url: 'https://example.test/about',
                snippet: 'Synthetic product provides reviewed notes.',
              },
            ],
          },
        });
      }
    );

    it('교정도 회사 근거를 고치지 못하면 회사만 빼고 나머지 결과를 저장한다', async () => {
      const fixture = await create('research');
      transport.create.mockResolvedValue(response(invalidPayload()));
      await deliver(researchWorker, fixture.payload);
      const completed = await research.findById(fixture.id);
      expect(completed).toMatchObject({
        status: 'completed',
        attemptCount: 1,
        errorCode: null,
        result: { identity: { name: { value: 'Synthetic product' } }, companyCandidate: null },
      });
      expect(completed?.result?.features).toHaveLength(5);
      expect(completed?.result?.warnings).toContain('OMITTED_COMPANY:1');
      expect(transport.create).toHaveBeenCalledTimes(2);
    });

    it('교정도 이름 근거를 고치지 못하면 한 attempt 안에서 실패하고 결과를 저장하지 않는다', async () => {
      const fixture = await create('research');
      const payload = draftPayload();
      payload.nameAnchors = [{ sourceId: 's1', excerpt: '인용할 수 없는 이름 설명' }];
      transport.create.mockResolvedValue(response(payload));
      await deliver(researchWorker, fixture.payload);
      expect(await research.findById(fixture.id)).toMatchObject({
        status: 'failed',
        attemptCount: 1,
        errorCode: 'INVALID_GENERATION',
        result: null,
      });
      expect(transport.create).toHaveBeenCalledTimes(2);
    });

    it.each(['만료', '새 lease'] as const)(
      '교정 중 %s 상태가 된 행에는 늦은 성공과 실패를 기록하지 않는다',
      async kind => {
        for (const valid of [true, false]) {
          const fixture = await create('research');
          let changed: Awaited<ReturnType<typeof research.findById>>;
          transport.create
            .mockReset()
            .mockResolvedValueOnce(response(invalidPayload()))
            .mockImplementation(async () => {
              await db
                .update(productResearchJobs)
                .set(kind === '만료' ? { leaseUntil: new Date(0) } : { leaseToken: randomUUID(), attemptCount: 2 })
                .where(eq(productResearchJobs.id, fixture.id));
              changed = await research.findById(fixture.id);
              return response(valid ? draftPayload() : invalidPayload());
            });
          await deliver(researchWorker, fixture.payload);
          expect(transport.create).toHaveBeenCalledTimes(2);
          expect(await research.findById(fixture.id)).toEqual(changed!);
          expect(changed!).toMatchObject({
            status: 'in_progress',
            result: null,
            errorCode: null,
          });
        }
      }
    );
  });

  describe('조사 LLM 실패의 실제 worker·저장 전이', () => {
    const createdJobs: string[] = [];
    async function createResearch() {
      const fixture = await create('research');
      createdJobs.push(fixture.id);
      return fixture;
    }
    beforeEach(() => {
      Container.set(LlmClient, new LlmClient(Container.get(LlmSettingService)));
    });
    afterEach(async () => {
      Container.set(LlmClient, client);
      for (const id of createdJobs) await db.delete(productResearchJobs).where(eq(productResearchJobs.id, id));
      createdJobs.length = 0;
    });
    const privateText = 'provider-private-body synthetic-provider-key';
    function failure(kind: string) {
      if (kind === 'connection') return new APIConnectionError({ message: privateText });
      const status = kind === 'unsupported' ? 400 : Number(kind);
      return new APIError(
        status,
        kind === 'unsupported'
          ? {
              message: privateText,
              code: 'unsupported_parameter',
              param: 'response_format',
            }
          : { message: privateText },
        privateText,
        new Headers()
      );
    }
    function respond(kind: string) {
      if (kind === 'length' || kind === 'refusal' || kind === 'content_filter') {
        return {
          choices: [
            {
              finish_reason: kind === 'refusal' ? 'stop' : kind,
              message: {
                content: '{"name":"partial"}',
                refusal: kind === 'refusal' ? privateText : null,
              },
            },
          ],
        };
      }
      throw failure(kind);
    }

    it.each([
      ['400', 'LLM_INVALID_REQUEST'],
      ['401', 'LLM_AUTHENTICATION_FAILED'],
      ['403', 'LLM_AUTHENTICATION_FAILED'],
      ['422', 'LLM_INVALID_REQUEST'],
      ['unsupported', 'LLM_STRUCTURED_OUTPUT_UNSUPPORTED'],
      ['length', 'LLM_RESPONSE_INCOMPLETE'],
      ['content_filter', 'LLM_RESPONSE_INCOMPLETE'],
      ['refusal', 'LLM_RESPONSE_REFUSED'],
    ])('%s는 한 attempt로 종료하고 공급자 원문과 부분 결과를 저장하지 않는다', async (kind, code) => {
      const fixture = await createResearch();
      transport.create.mockImplementation(async () => respond(kind));
      await deliver(researchWorker, fixture.payload);
      const row = await research.findById(fixture.id);
      expect(row).toMatchObject({
        status: 'failed',
        attemptCount: 1,
        errorCode: code,
        result: null,
      });
      expect(row!.errorMessage).toBeTruthy();
      expect(JSON.stringify(row)).not.toContain(privateText);
      expect(JSON.stringify(row)).not.toContain('synthetic-provider-key');
      expect(transport.create).toHaveBeenCalledTimes(1);
      expect(transport.search).toHaveBeenCalledTimes(5);
      await deliver(researchWorker, fixture.payload);
      expect(await research.findById(fixture.id)).toEqual(row);
      expect(transport.create).toHaveBeenCalledTimes(1);
      expect(transport.search).toHaveBeenCalledTimes(5);
    });

    it.each(['429', '503', 'connection'])(
      '%s는 전송 재시도 뒤 30초·120초 대기하고 세 번째 attempt에서 종료한다',
      async kind => {
        const fixture = await createResearch();
        transport.create.mockImplementation(async () => respond(kind));
        for (let attempt = 1; attempt <= 3; attempt++) {
          if (attempt > 1)
            await db
              .update(productResearchJobs)
              .set({ runNotBefore: new Date(0), nextDispatchAt: new Date(0) })
              .where(eq(productResearchJobs.id, fixture.id));
          await deliver(researchWorker, fixture.payload);
          const row = await research.findById(fixture.id);
          expect(row).toMatchObject({
            status: attempt === 3 ? 'failed' : 'pending',
            attemptCount: attempt,
            errorCode: 'LLM_UNAVAILABLE',
            result: null,
            leaseToken: null,
            leaseUntil: null,
          });
          if (attempt < 3) {
            expect(row!.runNotBefore!.getTime() - row!.updatedAt.getTime()).toBe(attempt === 1 ? 30_000 : 120_000);
            expect(row!.nextDispatchAt).toEqual(row!.runNotBefore);
          }
          expect(JSON.stringify(row)).not.toContain(privateText);
          expect(transport.create).toHaveBeenCalledTimes(attempt * 2);
          await deliver(researchWorker, fixture.payload);
          expect(await research.findById(fixture.id)).toEqual(row);
          expect(transport.create).toHaveBeenCalledTimes(attempt * 2);
        }
      },
      15_000
    );

    it.each(['expired', 'replaced'])(
      '%s lease에는 늦은 영구 오류와 일시 오류 모두 저장하지 않는다',
      async kind => {
        for (const status of ['401', '503', 'length', 'refusal']) {
          const fixture = await createResearch();
          let protectedRow: Awaited<ReturnType<typeof research.findById>>;
          transport.create.mockReset().mockImplementation(async () => {
            await db
              .update(productResearchJobs)
              .set(kind === 'expired' ? { leaseUntil: new Date(0) } : { leaseToken: randomUUID(), attemptCount: 2 })
              .where(eq(productResearchJobs.id, fixture.id));
            protectedRow = await research.findById(fixture.id);
            return respond(status);
          });
          await deliver(researchWorker, fixture.payload);
          expect(await research.findById(fixture.id)).toEqual(protectedRow!);
          expect(protectedRow!).toMatchObject({
            status: 'in_progress',
            result: null,
            errorCode: null,
          });
        }
      },
      15_000
    );

    it('호출자 deadline으로 취소되면 실패나 재예약을 저장하지 않는다', async () => {
      const fixture = await createResearch();
      transport.create.mockImplementation(
        async (_body, options) =>
          new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => reject(failure('401')), { once: true });
          })
      );
      await deliver(researchWorker, fixture.payload, 46_000);
      const row = await research.findById(fixture.id);
      expect(row).toMatchObject({
        status: 'in_progress',
        attemptCount: 1,
        result: null,
        errorCode: null,
      });
      expect(row!.leaseToken).toBeTruthy();
      expect(transport.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('실제 Brave 키 소비 경계', () => {
    beforeEach(() => {
      transport.realBrave = true;
      Container.set(LlmClient, new LlmClient(Container.get(LlmSettingService)));
    });
    afterEach(() => {
      Container.set(LlmClient, client);
      transport.realBrave = false;
    });

    it('활성 lease 중복은 키 조회와 검색·모델 호출을 시작하지 않는다', async () => {
      const fixture = await create('research');
      await research.claimJob({
        jobId: fixture.id,
        leaseToken: randomUUID(),
        leaseUntil: new Date(Date.now() + 300_000),
      });
      const claimed = await research.findById(fixture.id);
      await deliver(researchWorker, fixture.payload);
      expect(await research.findById(fixture.id)).toEqual(claimed);
      expect(settingsRead).not.toHaveBeenCalled();
      expect(transport.fetch).not.toHaveBeenCalled();
      expect(transport.search).not.toHaveBeenCalled();
      expect(transport.create).not.toHaveBeenCalled();
    });

    it('검색 키 SQL 장애는 30초·120초 backoff 후 세 번째 attempt에서 실패한다', async () => {
      const fixture = await create('research');
      const logs = [vi.spyOn(console, 'log'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')];
      for (const log of logs) log.mockImplementation(() => {});
      await connection`ALTER TABLE llm_settings RENAME TO unavailable_llm_settings`;
      try {
        for (let attempt = 1; attempt <= 3; attempt++) {
          if (attempt > 1)
            await db
              .update(productResearchJobs)
              .set({ runNotBefore: new Date(0), nextDispatchAt: new Date(0) })
              .where(eq(productResearchJobs.id, fixture.id));
          await deliver(researchWorker, fixture.payload);
          const row = await research.findById(fixture.id);
          expect(row).toMatchObject({
            attemptCount: attempt,
            status: attempt === 3 ? 'failed' : 'pending',
            errorCode: 'SEARCH_UNAVAILABLE',
            errorMessage: '저장된 LLM 설정을 읽지 못했습니다.',
            leaseToken: null,
            leaseUntil: null,
          });
          if (attempt < 3) {
            expect(row!.dispatchStatus).toBe('BACKOFF');
            expect(row!.runNotBefore!.getTime() - row!.updatedAt.getTime()).toBe(attempt === 1 ? 30_000 : 120_000);
            expect(row!.nextDispatchAt).toEqual(row!.runNotBefore);
          }
          const reads = settingsRead.mock.calls.length;
          await deliver(researchWorker, fixture.payload);
          expect(await research.findById(fixture.id)).toEqual(row);
          expect(settingsRead).toHaveBeenCalledTimes(reads);
          expect(transport.fetch).not.toHaveBeenCalled();
          expect(transport.create).not.toHaveBeenCalled();
          const visible = JSON.stringify([row, ...logs.map(log => log.mock.calls)]);
          for (const sensitive of [
            'synthetic-provider-key',
            'synthetic-stored-brave-key',
            'synthetic-environment-brave-key',
            'llm_settings',
            'select ',
            '42P01',
          ])
            expect(visible).not.toContain(sensitive);
        }
        // Existing research policy retries after two failed queries, not a second retry owner.
        expect(settingsRead).toHaveBeenCalledTimes(6);
        expect(transport.search).not.toHaveBeenCalled();
      } finally {
        await connection`ALTER TABLE unavailable_llm_settings RENAME TO llm_settings`;
        for (const log of logs) log.mockRestore();
      }
    }, 15_000);

    it('설정 복구 뒤 같은 due job의 다음 attempt가 실제 검색과 합성에 성공한다', async () => {
      const fixture = await create('research');
      await connection`ALTER TABLE llm_settings RENAME TO unavailable_llm_settings`;
      try {
        await deliver(researchWorker, fixture.payload);
        expect(await research.findById(fixture.id)).toMatchObject({ status: 'pending', attemptCount: 1 });
        expect(transport.fetch).not.toHaveBeenCalled();
        expect(transport.create).not.toHaveBeenCalled();
      } finally {
        await connection`ALTER TABLE unavailable_llm_settings RENAME TO llm_settings`;
      }
      await db
        .update(productResearchJobs)
        .set({ runNotBefore: new Date(0), nextDispatchAt: new Date(0) })
        .where(eq(productResearchJobs.id, fixture.id));
      transport.fetch.mockImplementation(async (url: URL, options: RequestInit) => {
        expect(url.origin + url.pathname).toBe('https://api.search.brave.com/res/v1/web/search');
        expect(options.headers).toMatchObject({ 'X-Subscription-Token': 'synthetic-stored-brave-key' });
        expect(options.signal).toBeInstanceOf(AbortSignal);
        return new Response(
          JSON.stringify({
            web: {
              results: [
                {
                  title: 'Synthetic product',
                  url: 'https://example.test/about',
                  description: 'Synthetic product provides reviewed notes.',
                },
              ],
            },
          }),
          { headers: { 'Content-Type': 'application/json' } }
        );
      });
      transport.create.mockResolvedValue({
        choices: [
          {
            message: {
              role: 'assistant',
              content: JSON.stringify({
                name: 'Synthetic product',
                nameAnchors: [{ sourceId: 's1', excerpt: 'Synthetic product' }],
                summary: null,
                summaryAnchors: [],
                categoryCandidates: [],
                features: [],
                tags: [],
                companyCandidate: null,
                alternativeCandidates: [],
                suggestedSlug: 'synthetic-product',
                warnings: [],
              }),
            },
            finish_reason: 'stop',
          },
        ],
      });
      await deliver(researchWorker, fixture.payload);
      const row = await research.findById(fixture.id);
      expect(row).toMatchObject({ id: fixture.id, status: 'completed', attemptCount: 2, model: 'model-before' });
      expect(row!.result!.identity.name.value).toBe('Synthetic product');
      expect(row!.result!.sources[0]!.url).toBe('https://example.test/about');
      expect(transport.fetch).toHaveBeenCalledTimes(5);
      expect(transport.create).toHaveBeenCalledOnce();
      expect(transport.search).not.toHaveBeenCalled();
      const reads = settingsRead.mock.calls.length;
      await deliver(researchWorker, fixture.payload);
      expect(await research.findById(fixture.id)).toEqual(row);
      expect(settingsRead).toHaveBeenCalledTimes(reads);
      expect(transport.fetch).toHaveBeenCalledTimes(5);
      expect(transport.create).toHaveBeenCalledOnce();
    }, 15_000);

    it.each([null, '   '])(
      '정상 조회의 키 부재(%j)는 재시도 없이 SEARCH_NOT_CONFIGURED로 끝난다',
      async braveApiKey => {
        process.env['BRAVE_API_KEY'] = '   ';
        await settings.updateSetting(current => ({
          thinkingLevel: current?.thinkingLevel ?? null,
          endpoint: 'https://synthetic-provider.test/v1',
          apiKey: 'synthetic-provider-key',
          model: 'model-before',
          braveApiKey,
        }));
        const fixture = await create('research');
        await deliver(researchWorker, fixture.payload);
        const row = await research.findById(fixture.id);
        expect(row).toMatchObject({ status: 'failed', attemptCount: 1, errorCode: 'SEARCH_NOT_CONFIGURED' });
        expect(settingsRead).toHaveBeenCalledOnce();
        await deliver(researchWorker, fixture.payload);
        expect(await research.findById(fixture.id)).toEqual(row);
        expect(settingsRead).toHaveBeenCalledOnce();
        expect(transport.fetch).not.toHaveBeenCalled();
        expect(transport.search).not.toHaveBeenCalled();
        expect(transport.create).not.toHaveBeenCalled();
      }
    );
  });

  it.each(
    ['Asia/Seoul', 'America/Los_Angeles'].flatMap(TimeZone =>
      (['검색 결과', '보충 검색', '보충 답변'] as const).map(saved => ({ TimeZone, saved }))
    )
  )('DB session 시간대가 $TimeZone여도 유효한 조사만 $saved 저장을 받는다', async ({ TimeZone, saved }) => {
    const zoned = postgres(databaseUrl!, { max: 1, prepare: false, connection: { TimeZone } });
    const repository = new PostgresqlProductResearchJobRepository(drizzle(zoned) as never);
    const leaseToken = randomUUID();
    const claim = async () => {
      const { id } =
        saved === '검색 결과'
          ? await create('research')
          : await requestSupplement((await insertSupplementParent()).id, '공식 이용 조건을 알려 주세요');
      const claimed = await research.claimJob({ jobId: id, leaseToken, leaseUntil: new Date(Date.now() + 60_000) });
      expect(claimed.claimed).toBe(true);
      return id;
    };
    const save = async (jobId: string) => {
      const lease = { jobId, leaseToken };
      if (saved === '검색 결과')
        return repository.saveSearchSnapshot({
          ...lease,
          snapshot: { sources: [], hash: 'snapshot', partialSearchFailure: false },
        });
      if (saved === '보충 검색') return repository.saveSupplementSearches({ ...lease, searches: [[]] });
      const completed = await repository.completeJob({
        ...lease,
        result: { answer: null, unresolvedReason: '확인하지 못했습니다.', anchors: [], sources: [] },
        sourceSnapshotHash: 'snapshot',
        promptVersion: 'prompt',
        model: 'model',
      });
      return completed !== null;
    };
    try {
      expect(await save(await claim())).toBe(true);

      const expired = await claim();
      await db
        .update(productResearchJobs)
        .set({ leaseUntil: new Date(Date.now() - 1000) })
        .where(eq(productResearchJobs.id, expired));
      const before = await research.findById(expired);
      expect(await save(expired)).toBe(false);
      expect(await research.findById(expired)).toEqual(before);
    } finally {
      await zoned.end({ timeout: 5 });
    }
  });

  it.each(['Asia/Seoul', 'America/Los_Angeles'])(
    'DB session 시간대가 %s여도 유효한 소개 작업만 결과를 저장한다',
    async TimeZone => {
      const zoned = postgres(databaseUrl!, { max: 1, prepare: false, connection: { TimeZone } });
      const repository = new PostgresqlProductDescriptionJobRepository(drizzle(zoned) as never);
      const leaseToken = randomUUID();
      const claim = async () => {
        const { id } = await create('description');
        const claimed = await description.claimJobLease({
          jobId: id,
          leaseToken,
          leaseUntil: new Date(Date.now() + 60_000),
        });
        expect(claimed).not.toBeNull();
        return id;
      };
      try {
        expect(await repository.completeJobLease(await claim(), leaseToken, 'completed')).not.toBeNull();

        const expired = await claim();
        await db
          .update(productDescriptionJobs)
          .set({ leaseUntil: new Date(Date.now() - 1000) })
          .where(eq(productDescriptionJobs.id, expired));
        expect(await repository.completeJobLease(expired, leaseToken, 'completed')).toBeNull();
        expect(await description.findJobById(expired)).toMatchObject({ status: 'in_progress' });
      } finally {
        await zoned.end({ timeout: 5 });
      }
    }
  );

  it.each(['research', 'supplement', 'translation'] as const)(
    '%s 실패 처리가 행 잠금을 기다리다 만료되면 새 소유자만 실패를 기록한다',
    async kind => {
      const { id } =
        kind === 'supplement'
          ? await requestSupplement((await insertSupplementParent()).id, '공식 이용 조건을 알려 주세요')
          : await create(kind);
      const table = connection(kind === 'translation' ? 'translation_jobs' : 'product_research_jobs');
      const claim = async (leaseToken: string, leaseUntil: Date) => {
        const lease = { jobId: id, leaseToken, leaseUntil };
        if (kind === 'translation') expect(await translation.claimJobLease(lease)).not.toBeNull();
        else expect((await research.claimJob(lease)).claimed).toBe(true);
      };
      const fail = (leaseToken: string, reason: string) =>
        kind === 'translation'
          ? translation.completeJobLease(id, leaseToken, 'failed', { error: reason })
          : research.failJob({ jobId: id, leaseToken, errorCode: 'INVALID_GENERATION', errorMessage: reason });
      const previous = randomUUID();
      const owner = randomUUID();
      const rejectBlockedFailure = async (deadline: Date, change: 'expire' | 'replace') => {
        await claim(previous, deadline);
        const { pending, locked } = await connection.begin(async tx => {
          const locked =
            change === 'replace'
              ? await tx`update ${table} set lease_token = ${owner} where id = ${id} returning *`
              : await tx`select * from ${table} where id = ${id} for update`;
          const pending = fail(previous, '이전 실패');
          await vi.waitFor(async () => {
            await tx`select pg_stat_clear_snapshot()`;
            const [row] =
              await tx`select clock_timestamp() < ${deadline.toISOString()}::timestamptz as valid from pg_stat_activity
              where pg_backend_pid() = any(pg_blocking_pids(pid))`;
            expect(row?.['valid']).toBe(true);
          });
          if (change === 'expire') await tx`select pg_sleep_until(${deadline.toISOString()}::timestamptz)`;
          return { pending, locked };
        });
        expect(await pending).toBeNull();
        expect(await connection`select * from ${table} where id = ${id}`).toEqual(locked);
      };

      const expiry = new Date(Date.now() + 1000);
      await rejectBlockedFailure(expiry, 'expire');
      vi.useFakeTimers({ toFake: ['Date'], now: expiry.getTime() - 60_000 });
      try {
        expect(await fail(previous, '느린 시계')).toBeNull();
      } finally {
        vi.useRealTimers();
      }

      await rejectBlockedFailure(new Date(Date.now() + 60_000), 'replace');
      expect(await fail(previous, '늦은 실패')).toBeNull();
      if (kind === 'translation') {
        await db
          .update(translationJobs)
          .set({ message: '보존', sourceHash: 'original', model: 'model-a', promptVersion: 'v2' })
          .where(eq(translationJobs.id, id));
      }
      await connection`update ${table} set updated_at = '2000-01-01' where id = ${id}`;
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 120_000 });
      try {
        expect(await fail(owner, '현재 실패')).not.toBeNull();
      } finally {
        vi.useRealTimers();
      }
      expect(await fail(owner, '중복 실패')).toBeNull();
      const [stored] = await connection`select *, updated_at between lease_until - interval '60 seconds'
        and (clock_timestamp() at time zone 'UTC') as fresh from ${table} where id = ${id}`;
      expect(stored).toMatchObject({
        status: kind === 'supplement' ? 'supplement_failed' : 'failed',
        fresh: true,
        ...(kind === 'translation'
          ? { error: '현재 실패', message: '보존', source_hash: 'original', model: 'model-a', prompt_version: 'v2' }
          : { error_code: 'INVALID_GENERATION', error_message: '현재 실패', stage: null }),
      });
    }
  );

  it.each(['description', 'translation', 'research'] as const)(
    '%s active lease duplicate never starts configuration or provider work',
    async kind => {
      const fixture = await create(kind);
      const lease = {
        jobId: fixture.id,
        leaseToken: randomUUID(),
        leaseUntil: new Date(Date.now() + 300_000),
      };
      if (kind === 'research') await research.claimJob(lease);
      else if (kind === 'description') await description.claimJobLease(lease);
      else await translation.claimJobLease(lease);
      const claimed = await fixture.read();
      await deliver(fixture.worker, fixture.payload);
      expect(await fixture.read()).toEqual(claimed);
      expect(settingsRead).not.toHaveBeenCalled();
      expect(transport.search).not.toHaveBeenCalled();
      expect(transport.create).not.toHaveBeenCalled();
    }
  );

  it.each(['description', 'translation', 'research'] as const)(
    '%s settings DB failure consumes fenced attempts, blocks duplicates and fails after three',
    async kind => {
      const fixture = await create(kind);
      // The actual settings repository fails while job/source tables remain available.
      await connection`ALTER TABLE llm_settings RENAME TO unavailable_llm_settings`;
      try {
        for (let attempt = 1; attempt <= 3; attempt++) {
          if (attempt > 1)
            await db
              .update(fixture.table)
              .set({ runNotBefore: new Date(0), nextDispatchAt: new Date(0) })
              .where(eq(fixture.table.id, fixture.id));
          await deliver(fixture.worker, fixture.payload);
          const row = await fixture.read();
          expect(row).toMatchObject({
            attemptCount: attempt,
            status: attempt === 3 ? 'failed' : 'pending',
          });
          const message = row && ('errorMessage' in row ? row.errorMessage : row.error);
          expect(message).toBe('저장된 LLM 설정을 읽지 못했습니다.');
          expect(JSON.stringify(row)).not.toContain('synthetic-provider-key');
          if (attempt < 3) {
            expect(row!.dispatchStatus).toBe('BACKOFF');
            const delay = row!.runNotBefore!.getTime() - row!.updatedAt.getTime();
            expect(delay).toBe(attempt === 1 ? 30_000 : 120_000);
          }
          const reads = settingsRead.mock.calls.length;
          const searches = transport.search.mock.calls.length;
          await deliver(fixture.worker, fixture.payload);
          expect(await fixture.read()).toEqual(row);
          expect(settingsRead).toHaveBeenCalledTimes(reads);
          expect(transport.search).toHaveBeenCalledTimes(searches);
        }
        expect(settingsRead).toHaveBeenCalledTimes(3);
        expect(transport.create).not.toHaveBeenCalled();
      } finally {
        await connection`ALTER TABLE unavailable_llm_settings RENAME TO llm_settings`;
      }
    },
    15_000
  );

  it.each(['description', 'translation', 'research'] as const)(
    '%s key rejection is recorded with the existing failure classification and no transport',
    async kind => {
      await settings.updateSetting(current => ({
        braveApiKey: current?.braveApiKey ?? null,
        thinkingLevel: current?.thinkingLevel ?? null,
        endpoint: 'https://custom-provider.test/v1',
        apiKey: process.env['OPEN_ROUTER_API_KEY']!,
        model: 'rejected-model',
      }));
      const fixture = await create(kind);
      await deliver(fixture.worker, fixture.payload);
      const row = await fixture.read();
      expect(row).toMatchObject({
        attemptCount: 1,
        status: kind === 'research' ? 'pending' : 'failed',
      });
      expect(row && ('errorMessage' in row ? row.errorMessage : row.error)).toBe(LLM_DEFAULT_KEY_REJECTION_MESSAGE);
      expect(transport.create).not.toHaveBeenCalled();
      const reads = settingsRead.mock.calls.length;
      await deliver(fixture.worker, fixture.payload);
      expect(await fixture.read()).toEqual(row);
      expect(settingsRead).toHaveBeenCalledTimes(reads);
    }
  );

  it('a successful attempt keeps model, endpoint and provenance when stored settings change mid-flight', async () => {
    const job = await translation.createJob({
      entityType: 'Product',
      entityId: product.id,
      fields: ['name', 'summary'],
    });
    transport.create.mockImplementation(async () => {
      if (transport.create.mock.calls.length === 1)
        await settings.updateSetting(current => ({
          braveApiKey: current?.braveApiKey ?? null,
          thinkingLevel: current?.thinkingLevel ?? null,
          endpoint: 'https://next-provider.test/v1',
          apiKey: 'synthetic-next-key',
          model: 'model-after',
        }));
      return {
        choices: [
          {
            message: { role: 'assistant', content: 'Synthetic English notes' },
            finish_reason: 'stop',
          },
        ],
      };
    });
    await deliver(translationWorker, {
      jobId: job.id,
      entityType: 'Product',
      entityId: product.id,
    });
    expect(await translation.findJobById(job.id)).toMatchObject({
      status: 'completed',
      attemptCount: 1,
      model: 'model-before',
    });
    expect(transport.create).toHaveBeenCalledTimes(3); // name writer, summary writer/reviewer
    for (const [request, options] of transport.create.mock.calls) {
      expect(request.model).toBe('model-before');
      expect(options.signal).toBeInstanceOf(AbortSignal);
    }
    expect(transport.constructors).toHaveBeenCalledWith(
      expect.objectContaining({
        baseURL: 'https://synthetic-provider.test/v1',
        apiKey: 'synthetic-provider-key',
        maxRetries: 0,
      })
    );
    const rows = await db.select().from(translations).where(eq(translations.entityId, product.id));
    expect(rows.filter(row => row.field === 'name' || row.field === 'summary')).toHaveLength(2);
    expect(rows.every(row => row.model === 'model-before')).toBe(true);
    const calls = transport.create.mock.calls.length;
    const reads = settingsRead.mock.calls.length;
    await deliver(translationWorker, {
      jobId: job.id,
      entityType: 'Product',
      entityId: product.id,
    });
    expect(transport.create).toHaveBeenCalledTimes(calls);
    expect(settingsRead).toHaveBeenCalledTimes(reads);
    const next = await translation.createJob({
      entityType: 'Product',
      entityId: product.id,
      fields: ['name'],
    });
    await deliver(translationWorker, {
      jobId: next.id,
      entityType: 'Product',
      entityId: product.id,
    });
    expect(await translation.findJobById(next.id)).toMatchObject({
      status: 'completed',
      model: 'model-after',
    });
  });

  it('description request IDs survive response loss and reject different targets through production GraphQL', async () => {
    let authorized = true;
    const server = createApolloServer({
      options: {
        resolvers: [ProductMutationResolver, ProductDescriptionMutationResolver, ProductDescriptionQueryResolver],
        container: Container,
        authChecker: () => authorized,
      },
      config: { playground: false },
    });
    const generate = `mutation($input: GenerateProductDescriptionInput!) {
      generateProductDescription(input: $input) { job { id status candidateHtml appliedAt } }
    }`;
    const retry = `mutation($id: String!, $requestId: String) {
      retryProductDescriptionJob(id: $id, requestId: $requestId) { id status candidateHtml appliedAt }
    }`;
    const execute = async (query: string, variables: Record<string, unknown>) => {
      const result = await server.executeOperation({ query, variables });
      if (result.body.kind !== 'single') throw new Error('Expected single GraphQL result');
      return result.body.singleResult;
    };
    try {
      const requestId = randomUUID();
      const variables = { input: { slug: product.slug, requestId } };
      const first = await execute(generate, variables); // Committed; pretend only this response was lost.
      expect(first.errors).toBeUndefined();
      const replay = await execute(generate, variables);
      expect(replay).toEqual(first);
      const same = await Promise.all(Array.from({ length: 4 }, () => execute(generate, variables)));
      expect(same).toEqual(Array(4).fill(first));
      const rows = await db
        .select()
        .from(productDescriptionJobs)
        .where(eq(productDescriptionJobs.requestKey, `request:${requestId}`));
      expect(rows).toHaveLength(1);
      const original = rows[0]!;
      const nextRequestId = randomUUID();
      const next = await execute(generate, {
        input: { slug: product.slug, requestId: nextRequestId },
      });
      expect(next.errors).toBeUndefined();
      expect(next.data).not.toEqual(first.data);
      const appliedAt = new Date('2026-11-01T03:24:00.000Z');
      const [applied] = await db
        .update(productDescriptionJobs)
        .set({ status: 'completed', candidateHtml: '<p>Applied candidate</p>', appliedAt })
        .where(eq(productDescriptionJobs.requestKey, `request:${nextRequestId}`))
        .returning();
      expect((await execute(generate, { input: { slug: product.slug, requestId: nextRequestId } })).data).toEqual({
        generateProductDescription: {
          job: {
            id: applied!.id,
            status: 'completed',
            candidateHtml: '<p>Applied candidate</p>',
            appliedAt: appliedAt.toISOString(),
          },
        },
      });
      const retryKey = randomUUID();
      await db
        .update(productDescriptionJobs)
        .set({ status: 'failed', error: 'original history' })
        .where(eq(productDescriptionJobs.id, original.id));
      const retried = await execute(retry, {
        id: original.id,
        requestId: retryKey,
      });
      expect(retried.errors).toBeUndefined();
      expect(await execute(retry, { id: original.id, requestId: retryKey })).toEqual(retried);
      const [appliedRetry] = await db
        .update(productDescriptionJobs)
        .set({ status: 'completed', candidateHtml: '<p>Applied retry</p>', appliedAt })
        .where(eq(productDescriptionJobs.requestKey, `request:${retryKey}`))
        .returning();
      expect((await execute(retry, { id: original.id, requestId: retryKey })).data).toEqual({
        retryProductDescriptionJob: {
          id: appliedRetry!.id,
          status: 'completed',
          candidateHtml: '<p>Applied retry</p>',
          appliedAt: appliedAt.toISOString(),
        },
      });
      const otherParent = await description.createJob({
        productId: product.id,
        status: 'failed',
      });
      const conflict = await execute(retry, {
        id: otherParent.id,
        requestId: retryKey,
      });
      expect(conflict.errors?.[0]?.extensions?.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
      const generationConflict = await execute(retry, {
        id: original.id,
        requestId,
      });
      expect(generationConflict.errors?.[0]?.extensions?.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
      const [otherProduct] = await db
        .insert(products)
        .values({
          name: '다른 상품',
          summary: '별도 대상',
          description: '<p>별도 소개</p>',
          slug: randomUUID(),
          logoUrl: 'https://example.test/other.png',
          categoryIds: [],
        })
        .returning();
      const differentTarget = await execute(generate, {
        input: { slug: otherProduct!.slug, requestId },
      });
      expect(differentTarget.errors?.[0]?.extensions?.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
      const invalid = await execute(generate, {
        input: { slug: product.slug, requestId: 'malformed' },
      });
      expect(invalid.errors?.[0]?.extensions?.code).toBe('product/invalid-args');
      authorized = false;
      expect((await execute(generate, variables)).errors).toHaveLength(1);
      expect((await execute(retry, { id: original.id, requestId: retryKey })).errors).toHaveLength(1);
      expect(await description.findJobById(original.id)).toMatchObject({
        status: 'failed',
        error: 'original history',
      });
    } finally {
      await server.stop();
    }
  });

  it('keeps the selected sources through GraphQL, PostgreSQL, the writer and candidate application', async () => {
    const [other] = await db
      .insert(products)
      .values({
        name: '다른 상품',
        slug: randomUUID(),
        summary: '',
        logoUrl: '',
        categoryIds: [],
      })
      .returning();
    const [linkA, linkB, linkC, linkD, foreign] = await db
      .insert(productLinks)
      .values(
        ['A', 'B', 'C', 'D', 'E'].map((letter, index) => ({
          id: product.id.slice(0, 20) + 'L' + letter,
          productId: index === 4 ? other!.id : product.id,
          title: `synthetic-link-${letter}`,
          iconUrl: '',
          link: `https://example.test/${letter}`,
          displayLink: letter,
        }))
      )
      .returning();
    const [flowA, flowB, flowC, emptyFlow] = await db
      .insert(productFlows)
      .values(
        ['A', 'B', 'C', 'D'].map(letter => ({
          id: product.id.slice(0, 20) + 'F' + letter,
          productId: product.id,
          title: `synthetic-flow-${letter}`,
          description: letter === 'D' ? '' : `flow metadata ${letter}`,
          platform: 'WEB',
          flowType: 'OTHER',
        }))
      )
      .returning();
    const [screenshot] = await db
      .insert(productScreenshots)
      .values({
        productId: product.id,
        title: '화면 제목',
        imageAlt: '전달할 대체 텍스트',
        imageUrl: 'https://example.test/never-send-this-image.png',
        platform: 'WEB',
        screenType: 'LIST',
      })
      .returning();

    const researchSources = ['A', 'B', 'C', 'D'].map((letter, index) => ({
      id: `s${index + 1}`,
      title: `조사 출처 ${letter}`,
      url: `https://example.test/research/${letter}`,
      hostname: 'example.test',
      snippet: `research snippet ${letter}`,
    }));
    await db.insert(productResearchJobs).values(
      [product.id, other!.id].map(materializedProductId => ({
        requestKey: randomUUID(),
        officialUrl: 'https://example.test',
        status: 'completed',
        materializedProductId,
        resultJson: JSON.stringify({ version: 1, sources: researchSources }),
      }))
    );

    const server = new ApolloServer({
      schema: buildSchemaSync({
        resolvers: [ProductMutationResolver, ProductDescriptionMutationResolver, ProductDescriptionQueryResolver],
        container: Container,
        authChecker: createAuthChecker(),
      }),
      formatError: (formatted, error) => formatServerError(formatted, error, false),
    });
    async function run(query: string, variables: Record<string, unknown>, admin = true) {
      const result = await server.executeOperation<{
        productDescriptionEvidenceOptions: Array<{
          kind: string;
          limit: number;
          options: Array<{ id: string; includedByDefault: boolean; evidence: { alt?: string } | null }>;
        }>;
        generateProductDescriptionFromEvidence: { job: { id: string } };
        applyProductDescriptionCandidate: { alreadyApplied: boolean; product: { description: string } };
        retryProductDescriptionJob: { id: string };
      }>(
        { query, variables },
        {
          contextValue: {
            getRoles: async () => (admin ? [AuthRole.Admin] : []),
            getUserIdOrThrow: async () => 'synthetic-editor',
          },
        }
      );
      if (result.body.kind !== 'single') throw new Error('Expected single GraphQL result');
      return result.body.singleResult;
    }

    const prepare = `query ($slug: String!) { productDescriptionEvidenceOptions(slug: $slug) {
      kind limit options { id includedByDefault evidence { title alt url platform screenType description } }
    } }`;
    const generate = `mutation ($input: GenerateProductDescriptionFromEvidenceInput!) {
      generateProductDescriptionFromEvidence(input: $input) { job { id } }
    }`;
    const apply = `mutation ($id: String!) {
      applyProductDescriptionCandidate(jobId: $id) { alreadyApplied product { description } }
    }`;
    const retry = `mutation ($id: String!) { retryProductDescriptionJob(id: $id) { id } }`;
    const slug = product.slug;
    const ids = [`link:${linkD!.id}`, `flow:${flowB!.id}`, `flow:${flowC!.id}`, `screenshot:${screenshot!.id}`];
    const variables = { input: { slug, requestId: randomUUID(), evidenceIds: ids } };
    try {
      expect((await run(prepare, { slug }, false)).errors?.[0]?.extensions?.code).toBe('UNAUTHORIZED');
      expect((await run(generate, variables, false)).errors?.[0]?.extensions?.code).toBe('UNAUTHORIZED');
      const catalog = await run(prepare, { slug });
      expect(catalog.errors).toBeUndefined();
      const groups = catalog.data!.productDescriptionEvidenceOptions;
      expect(groups.find(group => group.kind === 'link')).toMatchObject({
        limit: 3,
        options: [linkA, linkB, linkC, linkD].map((link, index) => ({
          id: `link:${link!.id}`,
          includedByDefault: index < 3,
        })),
      });
      expect(groups.find(group => group.kind === 'flow')?.options.at(-1)).toMatchObject({
        id: `flow:${emptyFlow!.id}`,
        includedByDefault: false,
        evidence: null,
      });
      expect(groups.find(group => group.kind === 'screenshot')?.options[0]?.evidence).toEqual({
        title: '화면 제목',
        alt: '전달할 대체 텍스트',
        url: null,
        platform: 'WEB',
        screenType: 'LIST',
        description: null,
      });
      expect(JSON.stringify(catalog)).not.toContain('never-send-this-image');

      const optionsForResearch = groups.find(group => group.kind === 'research')!.options;
      expect(optionsForResearch.map(option => option.includedByDefault)).toEqual([true, true, true, false]);
      const researchId = optionsForResearch[3]!.id;
      ids.push(researchId);
      const sharedUrlFromOtherProduct = (
        await run(prepare, { slug: other!.slug })
      ).data!.productDescriptionEvidenceOptions.find(group => group.kind === 'research')!.options[3]!.id;
      expect(sharedUrlFromOtherProduct).not.toBe(researchId);

      for (const evidenceIds of [
        [`link:${foreign!.id}`],
        [sharedUrlFromOtherProduct],
        [`flow:${emptyFlow!.id}`],
        [ids[0], ids[0]],
        [linkA, linkB, linkC, linkD].map(link => `link:${link!.id}`),
      ]) {
        const result = await run(generate, { input: { slug, requestId: randomUUID(), evidenceIds } });
        expect(result.errors?.[0]?.extensions?.code).toBe('product/invalid-args');
      }
      expect(
        await db.select().from(productDescriptionJobs).where(eq(productDescriptionJobs.productId, product.id))
      ).toHaveLength(0);

      const empty = await run(generate, { input: { slug, requestId: randomUUID(), evidenceIds: [] } });
      expect(empty.errors).toBeUndefined();
      expect(await description.findJobById(empty.data!.generateProductDescriptionFromEvidence.job.id)).toMatchObject({
        evidenceSelection: { version: 1, ids: [] },
      });

      const result = await run(generate, variables);
      expect(result.errors).toBeUndefined();
      const firstId = result.data!.generateProductDescriptionFromEvidence.job.id;
      expect(await run(generate, { input: { ...variables.input, evidenceIds: [...ids].reverse() } })).toEqual(result);
      expect(
        (await run(generate, { input: { ...variables.input, evidenceIds: [] } })).errors?.[0]?.extensions?.code
      ).toBe('IDEMPOTENCY_KEY_CONFLICT');
      expect(await description.findJobById(firstId)).toMatchObject({
        status: 'pending',
        evidenceSelection: { version: 1, ids: [...ids].sort() },
      });
      // Previous workers claim and recover only these two stored statuses.
      const legacyWorkerStatuses = ['pending', 'in_progress'];
      async function assertInvisibleToLegacyWorker() {
        const [row] = await db
          .select({ status: productDescriptionJobs.status })
          .from(productDescriptionJobs)
          .where(eq(productDescriptionJobs.id, firstId));
        expect(row).toBeDefined();
        expect(legacyWorkerStatuses).not.toContain(row!.status);
      }
      await assertInvisibleToLegacyWorker();
      expect(await description.findJobs({ status: 'pending' })).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: firstId, status: 'pending' })])
      );
      await db
        .update(productDescriptionJobs)
        .set({ updatedAt: new Date(0) })
        .where(eq(productDescriptionJobs.id, firstId));
      expect(await description.findRecoverableJobs({ now: new Date() })).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: firstId, status: 'pending', dispatchStatus: 'DISPATCH_RESERVED' }),
        ])
      );

      const candidate = {
        intro: { text: '도움말을 확인할 수 있습니다.', evidenceRefs: [ids[0]] },
        closing: { text: '문서 정보를 제공합니다.', evidenceRefs: ['product:summary'] },
        sections: [],
        recommendedIf: [],
        limitations: [],
      };
      const completion = { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(candidate) } }] };
      transport.create
        .mockImplementationOnce(async () => {
          await assertInvisibleToLegacyWorker();
          expect(await description.findJobById(firstId)).toMatchObject({
            status: 'in_progress',
            dispatchStatus: 'RUNNING',
          });
          return completion;
        })
        .mockResolvedValue(completion);
      await deliver(descriptionWorker, { jobId: firstId, productId: product.id });
      expect(transport.create).toHaveBeenCalledTimes(2);
      const writerRequest = JSON.stringify(transport.create.mock.calls[0]?.[0]);
      for (const id of ids) expect(writerRequest).toContain(id);
      for (const id of [linkA!.id, linkB!.id, linkC!.id, foreign!.id, flowA!.id]) {
        const kind = id === flowA!.id ? 'flow' : 'link';
        expect(writerRequest).not.toContain(`${kind}:${id}`);
      }
      expect(writerRequest).not.toContain('never-send-this-image');
      expect(writerRequest).toContain('research snippet D');
      expect(writerRequest).toContain(researchSources[3]!.url);
      expect(writerRequest).not.toContain('research snippet A');
      expect(writerRequest).not.toContain(researchSources[0]!.url);
      const first = await description.findJobById(firstId);
      expect(first).toMatchObject({ status: 'completed', evidenceHashVersion: 'v2', appliedAt: null });
      expect(
        first?.reviewSnapshot?.evidence.items
          .slice(1)
          .map(item => item.id)
          .sort()
      ).toEqual([...ids].sort());
      expect((await db.select().from(products).where(eq(products.id, product.id)))[0]?.description).toBe('<p>원문</p>');

      const otherCandidate = await run(generate, { input: { ...variables.input, requestId: randomUUID() } });
      const otherCandidateId = otherCandidate.data!.generateProductDescriptionFromEvidence.job.id;
      await deliver(descriptionWorker, { jobId: otherCandidateId, productId: product.id });
      await db.update(productLinks).set({ title: 'changed selected source' }).where(eq(productLinks.id, linkD!.id));
      expect((await run(apply, { id: otherCandidateId })).errors?.[0]?.extensions?.code).toBe('STALE_CANDIDATE');
      expect((await description.findJobById(otherCandidateId))?.appliedAt).toBeNull();
      const readHistory = () =>
        db.select().from(productContentHistory).where(eq(productContentHistory.productId, product.id));
      expect(await readHistory()).toEqual([]);

      await db.update(productLinks).set({ title: linkD!.title }).where(eq(productLinks.id, linkD!.id));
      await db.update(productLinks).set({ title: 'changed excluded source' }).where(eq(productLinks.id, linkA!.id));
      const applied = await run(apply, { id: firstId });
      expect(applied.errors).toBeUndefined();
      expect(applied.data?.applyProductDescriptionCandidate.product.description).toContain(
        '도움말을 확인할 수 있습니다.'
      );
      const replayedApply = await run(apply, { id: firstId });
      expect(replayedApply.errors).toBeUndefined();
      expect(replayedApply.data?.applyProductDescriptionCandidate.alreadyApplied).toBe(true);
      expect(await readHistory()).toEqual([
        expect.objectContaining({
          reason: 'CANDIDATE',
          editorId: 'synthetic-editor',
          before: expect.objectContaining({ description: '<p>원문</p>' }),
          after: expect.objectContaining({
            description: applied.data?.applyProductDescriptionCandidate.product.description,
          }),
        }),
      ]);

      const failed = await run(generate, { input: { ...variables.input, requestId: randomUUID() } });
      const failedId = failed.data!.generateProductDescriptionFromEvidence.job.id;
      // An invalid persisted selection must fail before either external model request.
      await db
        .update(productDescriptionJobs)
        .set({ evidenceSelection: false as never })
        .where(eq(productDescriptionJobs.id, failedId));
      const modelCalls = transport.create.mock.calls.length;
      await deliver(descriptionWorker, { jobId: failedId, productId: product.id });
      expect(transport.create).toHaveBeenCalledTimes(modelCalls);
      const [failedRow] = await db.select().from(productDescriptionJobs).where(eq(productDescriptionJobs.id, failedId));
      // The previous API only accepts pending or failed, and cannot copy a stored selection.
      expect(['pending', 'failed']).not.toContain(failedRow!.status);
      expect(await description.findJobs({ status: 'failed' })).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: failedId, status: 'failed' })])
      );
      expect((await run(retry, { id: failedId })).errors?.[0]?.extensions?.code).toBe('product/invalid-args');

      await db
        .update(productDescriptionJobs)
        .set({ evidenceSelection: { version: 1, ids: [...ids].sort() } })
        .where(eq(productDescriptionJobs.id, failedId));
      const retried = await run(retry, { id: failedId });
      expect(retried.errors).toBeUndefined();
      expect(await description.findJobById(retried.data!.retryProductDescriptionJob.id)).toMatchObject({
        status: 'pending',
        retryOfJobId: failedId,
        evidenceSelection: { version: 1, ids: [...ids].sort() },
      });
      await db.delete(productLinks).where(eq(productLinks.id, linkD!.id));
      expect(
        (await run(generate, { input: { ...variables.input, requestId: randomUUID() } })).errors?.[0]?.extensions?.code
      ).toBe('product/invalid-args');
      const replay = await run(generate, variables);
      expect(replay.errors).toBeUndefined();
      expect(replay.data?.generateProductDescriptionFromEvidence.job.id).toBe(firstId);
    } finally {
      await server.stop();
    }
  });

  describe('소개 작업의 재시도 완료', () => {
    const candidate = {
      candidateHtml: '<p>재시도 후 검토된 소개</p>',
      candidateDocument: { intro: { text: '검토된 소개', evidenceRefs: [] } },
      evidenceHash: 'retry-evidence',
      evidenceHashVersion: 'v2',
      baseDescriptionHash: 'original-description',
      writerModel: 'synthetic-writer',
      reviewerModel: 'synthetic-reviewer',
      writerPromptVersion: 'writer-v1',
      reviewerPromptVersion: 'reviewer-v1',
      rendererVersion: 'renderer-v1',
    };

    const generated = { ...candidate, omissions: { paragraphs: 0, recommendations: 0, links: 0 } };

    function serviceFor(generate: { execute: ReturnType<typeof vi.fn> }) {
      return new ProductDescriptionJobService(
        new GetProduct(new PostgresqlProductRepository(db as never)),
        generate as unknown as GenerateProductDescriptionCandidate,
        description,
        { sendJob: async () => true } as never
      );
    }

    it('같은 job의 503 후 성공은 후보와 error=null을 저장하고 단건·목록 GraphQL로 반환한다', async () => {
      const job = await description.createJob({ productId: product.id });
      const generate = {
        execute: vi.fn().mockRejectedValueOnce(new RetryableError('synthetic 503', 503)).mockResolvedValue(generated),
      };
      const service = serviceFor(generate);
      await service.executeJob(job.id, product.id, {
        leaseToken: 'first-attempt',
      });
      expect(await description.findJobById(job.id)).toMatchObject({
        status: 'pending',
        attemptCount: 1,
        error: 'synthetic 503',
        candidateHtml: null,
      });
      await db
        .update(productDescriptionJobs)
        .set({ runNotBefore: new Date(0) })
        .where(eq(productDescriptionJobs.id, job.id));
      await service.executeJob(job.id, product.id, {
        leaseToken: 'second-attempt',
      });
      const saved = await description.findJobById(job.id);
      expect(saved).toMatchObject({
        id: job.id,
        status: 'completed',
        attemptCount: 2,
        error: null,
        ...candidate,
        candidateDocument: JSON.stringify(candidate.candidateDocument),
      });
      const schema = buildSchemaSync({
        resolvers: [ProductDescriptionQueryResolver],
        container: Container,
        authChecker: () => true,
      });
      const result = await graphql({
        schema,
        source: `query { productDescriptionJob(id: "${job.id}") { id status error message candidateHtml }
          productDescriptionJobs(status: "completed", limit: 100) { id status error message } }`,
      });
      expect(result.errors).toBeUndefined();
      const summary = {
        id: job.id,
        status: 'completed',
        error: null,
        message: 'AI 소개 생성이 완료되었습니다.',
      };
      expect(result.data?.productDescriptionJob).toEqual({
        ...summary,
        candidateHtml: candidate.candidateHtml,
      });
      expect(result.data?.productDescriptionJobs).toContainEqual(summary);
      await service.executeJob(job.id, product.id);
      expect(generate.execute).toHaveBeenCalledTimes(2);
      expect(await description.findJobById(job.id)).toEqual(saved);
    });

    it('재시도 소진 오류와 수동 retry의 원래 실패 행은 새 작업이 성공해도 유지한다', async () => {
      const job = await description.createJob({ productId: product.id });
      const generate = {
        execute: vi.fn().mockRejectedValue(new RetryableError('provider unavailable', 503)),
      };
      const service = serviceFor(generate);
      for (let attempt = 1; attempt <= 3; attempt++) {
        await db
          .update(productDescriptionJobs)
          .set({ runNotBefore: new Date(0) })
          .where(eq(productDescriptionJobs.id, job.id));
        await service.executeJob(job.id, product.id, {
          leaseToken: `attempt-${attempt}`,
        });
      }
      const failed = await description.findJobById(job.id);
      expect(failed).toMatchObject({
        status: 'failed',
        attemptCount: 3,
        error: 'provider unavailable',
      });
      const retry = await service.retryProductDescriptionJob(job.id);
      expect(retry).toMatchObject({ status: 'pending', retryOfJobId: job.id });
      generate.execute.mockResolvedValue(generated);
      await service.executeJob(retry.id, product.id);
      expect(await description.findJobById(retry.id)).toMatchObject({
        status: 'completed',
        error: null,
        candidateHtml: candidate.candidateHtml,
      });
      expect(await description.findJobById(job.id)).toEqual(failed);
    });

    it.each(['worker', 'recovery'] as const)(
      '마지막 시도가 끊긴 작업은 %s가 실패로 닫고 실패했다고 알린다',
      async closedBy => {
        const job = await description.createJob({ productId: product.id });
        await db
          .update(productDescriptionJobs)
          .set({
            status: 'in_progress',
            message: 'LLM으로 AI 소개를 생성하고 있습니다...',
            attemptCount: 3,
            leaseToken: 'lost-worker',
            leaseUntil: new Date(0),
            nextDispatchAt: new Date(0),
            runNotBefore: new Date(0),
          })
          .where(eq(productDescriptionJobs.id, job.id));

        if (closedBy === 'worker') {
          await description.claimJobLease({
            jobId: job.id,
            leaseToken: 'next',
            leaseUntil: new Date(Date.now() + 60_000),
          });
        } else {
          await description.findRecoverableJobs({ now: new Date() });
        }

        expect(await description.findJobById(job.id)).toMatchObject({
          status: 'failed',
          error: 'RETRY_EXHAUSTED',
          message: 'AI 소개 생성에 실패했습니다.',
        });
      }
    );

    it.each(['다른 token', '만료', '완료 여유 부족', '이미 실패'] as const)(
      '%s 상태로 바뀐 lease의 늦은 성공은 오류와 후보를 포함한 행 전체를 바꾸지 않는다',
      async state => {
        const job = await description.createJob({ productId: product.id });
        let before: Awaited<ReturnType<typeof description.findJobById>>;
        const service = serviceFor({
          execute: vi.fn(async () => {
            await db
              .update(productDescriptionJobs)
              .set({
                error: 'preserved earlier failure',
                candidateHtml: '<p>preserved candidate</p>',
                ...(state === '다른 token' ? { leaseToken: 'new-owner' } : {}),
                ...(state === '만료' ? { leaseUntil: new Date(0) } : {}),
                ...(state === '완료 여유 부족' ? { leaseUntil: new Date(Date.now() + 1_000) } : {}),
                ...(state === '이미 실패' ? { status: 'failed' } : {}),
              })
              .where(eq(productDescriptionJobs.id, job.id));
            before = await description.findJobById(job.id);
            return generated;
          }),
        });
        await service.executeJob(job.id, product.id, {
          leaseToken: 'original-owner',
        });
        expect(before!).toMatchObject({
          error: 'preserved earlier failure',
          candidateHtml: '<p>preserved candidate</p>',
        });
        expect(await description.findJobById(job.id)).toEqual(before!);
      }
    );
  });

  it('actual GraphQL job queries and mutations retain scheduling values and new logical retry origins', async () => {
    const schema = buildSchemaSync({
      resolvers: [
        ProductDescriptionQueryResolver,
        ProductDescriptionMutationResolver,
        ProductMutationResolver,
        TranslationQueryResolver,
        TranslationMutationResolver,
      ],
      container: Container,
      authChecker: () => true,
    });
    async function assertPendingResponse(
      response: unknown,
      table: typeof productDescriptionJobs | typeof translationJobs,
      retryOfJobId: string | null
    ) {
      if (!response || typeof response !== 'object' || !('id' in response) || typeof response.id !== 'string')
        throw new Error('Expected an actual job response with ID');
      const [row] = await db.select().from(table).where(eq(table.id, response.id));
      expect(row).toBeDefined();
      expect(response).toEqual({
        id: row!.id,
        dispatchStatus: 'DUE',
        runNotBefore: row!.runNotBefore.toISOString(),
        nextDispatchAt: row!.nextDispatchAt.toISOString(),
        retryOfJobId,
      });
      return row!.id;
    }
    const desc = await description.createJob({ productId: product.id });
    const trans = await translation.createJob({
      entityType: 'Product',
      entityId: product.id,
      fields: ['name'],
    });
    const future = new Date(Date.now() + 90_000);
    const reserved = new Date(Date.now() + 45_000);
    await db
      .update(productDescriptionJobs)
      .set({ runNotBefore: future, nextDispatchAt: reserved })
      .where(eq(productDescriptionJobs.id, desc.id));
    await db
      .update(translationJobs)
      .set({ runNotBefore: new Date(0), nextDispatchAt: reserved })
      .where(eq(translationJobs.id, trans.id));
    const queried = await graphql({
      schema,
      source: `query { productDescriptionJob(id: "${desc.id}") { ${schedulingFields} }
      productDescriptionJobs { id ${schedulingFields} } translationJob(id: "${trans.id}") { ${schedulingFields} }
      translationJobs { id ${schedulingFields} } }`,
    });
    expect(queried.errors).toBeUndefined();
    expect(queried.data?.productDescriptionJob).toEqual({
      dispatchStatus: 'BACKOFF',
      runNotBefore: future.toISOString(),
      nextDispatchAt: reserved.toISOString(),
      retryOfJobId: null,
    });
    expect(queried.data?.translationJob).toEqual({
      dispatchStatus: 'DISPATCH_RESERVED',
      runNotBefore: new Date(0).toISOString(),
      nextDispatchAt: reserved.toISOString(),
      retryOfJobId: null,
    });
    expect(queried.data?.productDescriptionJobs).toContainEqual({
      id: desc.id,
      ...(queried.data?.productDescriptionJob as object),
    });
    expect(queried.data?.translationJobs).toContainEqual({
      id: trans.id,
      ...(queried.data?.translationJob as object),
    });
    await db.update(productDescriptionJobs).set({ status: 'failed' }).where(eq(productDescriptionJobs.id, desc.id));
    await db.update(translationJobs).set({ status: 'failed' }).where(eq(translationJobs.id, trans.id));
    let translationRetryId: string | undefined;
    for (const [mutation, id] of [
      ['retryProductDescriptionJob', desc.id],
      ['retryTranslationJob', trans.id],
    ]) {
      const result = await graphql({
        schema,
        source: `mutation { ${mutation}(id: "${id}") { id ${schedulingFields} } }`,
      });
      expect(result.errors).toBeUndefined();
      const response = result.data?.[mutation];
      const retryId = await assertPendingResponse(
        response,
        mutation === 'retryProductDescriptionJob' ? productDescriptionJobs : translationJobs,
        id!
      );
      expect(retryId).not.toBe(id);
      if (mutation === 'retryTranslationJob') translationRetryId = retryId;
    }
    const requested = await graphql({
      schema,
      source: `mutation { requestTranslation(entityType: "Product", entityId: "${product.id}", fields: ["name"]) {
      id ${schedulingFields} } requestProductTranslation(productId: "${product.id}") { id ${schedulingFields} } }`,
    });
    expect(requested.errors).toBeUndefined();
    const requestedTranslationId = await assertPendingResponse(
      requested.data?.requestTranslation,
      translationJobs,
      trans.id
    );
    expect(requestedTranslationId).toBe(translationRetryId);
    const requestedBundleId = await assertPendingResponse(
      requested.data?.requestProductTranslation,
      translationJobs,
      null
    );
    expect(requestedBundleId).not.toBe(translationRetryId);
    const generated = await graphql({
      schema,
      source: `mutation { generateProductDescription(input: { slug: "${product.slug}" }) {
      job { id ${schedulingFields} } } }`,
    });
    expect(generated.errors).toBeUndefined();
    const generatedPayload = generated.data?.generateProductDescription;
    if (!generatedPayload || typeof generatedPayload !== 'object' || !('job' in generatedPayload))
      throw new Error('Expected description generation payload');
    await assertPendingResponse(generatedPayload.job, productDescriptionJobs, null);
    const appliedAt = new Date('2026-09-12T03:04:05.000Z');
    const storedHtml = '<blockquote>stored &amp; reviewed candidate</blockquote>';
    await db
      .update(productDescriptionJobs)
      .set({
        status: 'completed',
        appliedAt,
        candidateHtml: storedHtml,
        retryOfJobId: 'historical-original',
        runNotBefore: future,
        nextDispatchAt: reserved,
      })
      .where(eq(productDescriptionJobs.id, desc.id));
    const applied = await graphql({
      schema,
      contextValue: { getUserIdOrThrow: async () => 'fixture-editor' },
      source: `mutation { applyProductDescriptionCandidate(jobId: "${desc.id}") {
      alreadyApplied job { ${schedulingFields} appliedAt candidateHtml } } }`,
    });
    expect(applied.errors).toBeUndefined();
    expect(applied.data?.applyProductDescriptionCandidate).toEqual({
      alreadyApplied: true,
      job: {
        dispatchStatus: 'COMPLETED',
        runNotBefore: future.toISOString(),
        nextDispatchAt: reserved.toISOString(),
        retryOfJobId: 'historical-original',
        appliedAt: appliedAt.toISOString(),
        candidateHtml: storedHtml,
      },
    });
    expect((await db.select().from(products).where(eq(products.id, product.id)))[0]?.description).toBe('<p>원문</p>');
    const jobFields = schema.getTypeMap();
    for (const name of Object.keys(jobFields).filter(name => /^(TranslationJob|ProductDescriptionJob)/.test(name))) {
      const graph = jobFields[name];
      expect(graph && isObjectType(graph) && Object.keys(graph.getFields())).not.toContain('leaseToken');
      expect(graph && isObjectType(graph) && Object.keys(graph.getFields())).not.toContain('apiKey');
    }
  });
  it('keeps current candidate addresses after an independent canonical slug commit on the same warm GraphQL reader', async () => {
    const schema = buildSchemaSync({
      resolvers: [ProductDescriptionQueryResolver, ProductDescriptionMutationResolver],
      container: Container,
      authChecker: () => true,
    });
    const original = await description.createJob({ productId: product.id });
    const historical = await description.createJob({ productId: product.id });
    await db
      .update(productDescriptionJobs)
      .set({ status: 'failed', error: '보존할 실패', candidateHtml: '<p>실패 전 저장</p>' })
      .where(eq(productDescriptionJobs.id, original.id));
    await db
      .update(productDescriptionJobs)
      .set({ status: 'completed', candidateHtml: '<h2>과거 후보</h2>', appliedAt: new Date('2026-10-01T00:00:00Z') })
      .where(eq(productDescriptionJobs.id, historical.id));
    const before = await db
      .select()
      .from(productDescriptionJobs)
      .where(eq(productDescriptionJobs.productId, product.id));
    const query = `query { productDescriptionJob(id: "${original.id}") { id productId productSlug }
      productDescriptionJobs(limit: 1000) { id productId productSlug } }`;
    const warm = await graphql({ schema, source: query });
    expect(warm.errors).toBeUndefined();
    expect(warm.data?.productDescriptionJob).toEqual({
      id: original.id,
      productId: product.id,
      productSlug: product.slug,
    });
    const writerConnection = postgres(databaseUrl!, { max: 1, prepare: false });
    const writerDb = drizzle(writerConnection);
    const currentSlug = `renamed-${randomUUID()}`;
    try {
      const writer = new PostgresqlProductRepository(writerDb as never);
      await writer.updateById(product.id, current => {
        current.slug = currentSlug;
        return current;
      });
    } finally {
      await writerConnection.end({ timeout: 5 });
    }
    const fresh = await graphql({ schema, source: query });
    expect(fresh.errors).toBeUndefined();
    expect(fresh.data?.productDescriptionJob).toEqual({
      id: original.id,
      productId: product.id,
      productSlug: currentSlug,
    });
    expect(fresh.data?.productDescriptionJobs).toContainEqual({
      id: historical.id,
      productId: product.id,
      productSlug: currentSlug,
    });
    expect(fresh.data?.productDescriptionJobs).toContainEqual({
      id: original.id,
      productId: product.id,
      productSlug: currentSlug,
    });
    const retry = await graphql({
      schema,
      source: `mutation { retryProductDescriptionJob(id: "${original.id}") { id productId productSlug ${schedulingFields} } }`,
    });
    expect(retry.errors).toBeUndefined();
    const retried = retry.data?.retryProductDescriptionJob as { id: string; productSlug: string; retryOfJobId: string };
    expect(retried).toMatchObject({
      productId: product.id,
      productSlug: currentSlug,
      retryOfJobId: original.id,
      dispatchStatus: 'DUE',
    });
    expect(retried.id).not.toBe(original.id);
    expect(await description.findJobById(retried.id)).toMatchObject({
      id: retried.id,
      productId: product.id,
      retryOfJobId: original.id,
      status: 'pending',
    });
    const after = await db
      .select()
      .from(productDescriptionJobs)
      .where(eq(productDescriptionJobs.productId, product.id));
    for (const row of before) expect(after).toContainEqual(row);
    expect(after).toHaveLength(before.length + 1);
    expect((await db.select().from(products).where(eq(products.id, product.id)))[0]).toMatchObject({
      slug: currentSlug,
      description: '<p>원문</p>',
    });
    expect(transport.create).not.toHaveBeenCalled();
    expect(transport.search).not.toHaveBeenCalled();
    expect(transport.fetch).not.toHaveBeenCalled();
  });

  describe('로컬 전송에서의 실제 검색 본문 중단', () => {
    beforeEach(() => {
      transport.realBrave = true;
      Container.set(LlmClient, new LlmClient(Container.get(LlmSettingService)));
      // 중단이 본문에 연결되지 않은 결함에서는 완성된 성공 payload가 저장되어 진단 가능한 실패가 되게 한다.
      transport.create.mockResolvedValue({
        choices: [
          {
            message: {
              role: 'assistant',
              content: JSON.stringify({
                name: 'Synthetic product',
                nameAnchors: [{ sourceId: 's1', excerpt: 'Synthetic product' }],
                summary: null,
                summaryAnchors: [],
                categoryCandidates: [],
                features: [],
                tags: [],
                companyCandidate: null,
                alternativeCandidates: [],
                suggestedSlug: 'synthetic-product',
                warnings: [],
              }),
            },
            finish_reason: 'stop',
          },
        ],
      });
    });
    afterEach(() => {
      Container.set(LlmClient, client);
      transport.realBrave = false;
    });

    it('성공 뒤 stalled body의 연속 두 실패는 30초·120초 backoff 후 세 번째 attempt에서 failed로 끝난다', async () => {
      const fixture = await create('research');
      const expectedQueries = ProductResearchService.buildQueries('example.test', 'https://example.test/');
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
      try {
        for (let attempt = 1; attempt <= 3; attempt++) {
          const server = await startBodyServer([expectedQueries[1]!, expectedQueries[2]!], SUCCESS_BODY);
          isolateBraveTransport(server, () => vi.advanceTimersByTime(10_000));
          try {
            if (attempt > 1)
              await db
                .update(productResearchJobs)
                .set({ runNotBefore: new Date(0), nextDispatchAt: new Date(0) })
                .where(eq(productResearchJobs.id, fixture.id));
            await deliver(researchWorker, fixture.payload);
            const row = await research.findById(fixture.id);
            // 성공 뒤 연속된 TIMEOUT 두 번은 재시도 예약만 남긴다.
            expect(row).toMatchObject({
              attemptCount: attempt,
              status: attempt === 3 ? 'failed' : 'pending',
              errorCode: 'SEARCH_UNAVAILABLE',
              leaseToken: null,
              leaseUntil: null,
              result: null,
            });
            if (attempt < 3) {
              expect(row!.dispatchStatus).toBe('BACKOFF');
              expect(row!.runNotBefore!.getTime() - row!.updatedAt.getTime()).toBe(attempt === 1 ? 30_000 : 120_000);
              expect(row!.nextDispatchAt).toEqual(row!.runNotBefore);
            }
            await server.drained();
            await server.stalledDone();
            // 중단 뒤에 완성된 성공 payload는 저장되지 않는다.
            expect((await research.findById(fixture.id))!.result).toBeNull();
            // 이전 요청 종료 전에 다음 요청이 시작되지 않았다.
            expect(server.maxConcurrent).toBe(1);
            expect(server.queries).toEqual(expectedQueries.slice(0, 3));
            expect(server.closes.filter(kind => kind === 'aborted')).toHaveLength(2);
            expect(server.closes.filter(kind => kind === 'finished')).toHaveLength(1);
          } finally {
            await server.close();
          }
        }
      } finally {
        vi.useRealTimers();
      }
    }, 30_000);

    it('실패→성공→실패 뒤 나머지 검색을 마치고 부분 실패 경고와 유효 근거를 PostgreSQL에 보존한다', async () => {
      const fixture = await create('research');
      const expectedQueries = ProductResearchService.buildQueries('example.test', 'https://example.test/');
      const server = await startBodyServer([expectedQueries[0]!, expectedQueries[2]!], SUCCESS_BODY);
      isolateBraveTransport(server, () => vi.advanceTimersByTime(10_000));
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
      try {
        await deliver(researchWorker, fixture.payload);
        const completed = await research.findById(fixture.id);
        expect(completed).toMatchObject({
          status: 'completed',
          attemptCount: 1,
          dispatchStatus: 'COMPLETED',
          errorCode: null,
          errorMessage: null,
          result: {
            identity: { name: { value: 'Synthetic product' } },
            sources: [{ url: 'https://example.test/about', snippet: 'Synthetic product provides reviewed notes.' }],
            warnings: expect.arrayContaining(['PARTIAL_SEARCH_FAILURE']),
          },
        });
        expect(transport.create).toHaveBeenCalledTimes(1);
        await server.drained();
        await server.stalledDone();
        expect(await research.findById(fixture.id)).toEqual(completed);
        expect(server.queries).toEqual(expectedQueries);
        expect(server.maxConcurrent).toBe(1);
        expect(server.closes.filter(kind => kind === 'aborted')).toHaveLength(2);
        expect(server.closes.filter(kind => kind === 'finished')).toHaveLength(3);
      } finally {
        await server.close();
        vi.useRealTimers();
      }
    });

    it('부모 중단은 terminal 확정 없이 lease를 남기고, lease 만료 recovery의 다음 attempt가 정상 응답을 저장한다', async () => {
      const fixture = await create('research');
      const expectedQueries = ProductResearchService.buildQueries('example.test', 'https://example.test/');
      const server = await startBodyServer([expectedQueries[0]!, expectedQueries[1]!], SUCCESS_BODY);
      // Lambda 예산 16초: 첫 요청 budget(10초) 뒤 두 번째 요청의 본문이 멈춘 상태에서 부모 deadline이 중단한다.
      const advances = [10_000, 6_000];
      isolateBraveTransport(server, () => vi.advanceTimersByTime(advances.shift() ?? 10_000));
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
      try {
        await deliver(researchWorker, fixture.payload, 46_000);
        const interrupted = await research.findById(fixture.id);
        // 부모 중단은 terminal 확정 없이 in_progress lease만 남긴다.
        expect(interrupted).toMatchObject({
          status: 'in_progress',
          attemptCount: 1,
          errorCode: null,
        });
        expect(interrupted!.leaseToken).not.toBeNull();
        expect(interrupted!.leaseUntil!.getTime()).toBeGreaterThan(Date.now());
        await server.drained();
        await server.stalledDone();
        // 중단 뒤에 완성된 성공 payload는 저장되지 않는다.
        expect((await research.findById(fixture.id))!.result).toBeNull();
        expect(server.maxConcurrent).toBe(1);
        expect(server.closes).toEqual(['aborted', 'aborted']);

        // 만료된 lease는 기존 recovery가 재발견한다.
        await db
          .update(productResearchJobs)
          .set({ leaseUntil: new Date(0), nextDispatchAt: new Date(0) })
          .where(eq(productResearchJobs.id, fixture.id));
        const recoverable = await research.findRecoverableJobs({ now: new Date() });
        expect(recoverable.map(job => job.id)).toContain(fixture.id);

        // 복구된 다음 attempt는 정상 응답을 저장한다.
        server.stallQueries.length = 0;
        await deliver(researchWorker, fixture.payload);
        const row = await research.findById(fixture.id);
        expect(row).toMatchObject({ id: fixture.id, status: 'completed', attemptCount: 2, model: 'model-before' });
        expect(row!.result!.identity.name.value).toBe('Synthetic product');
        expect(row!.result!.sources[0]!.url).toBe('https://example.test/about');
        await server.drained();
        expect(server.maxConcurrent).toBe(1);
      } finally {
        vi.useRealTimers();
        await server.close();
      }
    }, 30_000);
  });
});

const nativeFetch = globalThis.fetch.bind(globalThis);
// fake timer을 켠 상태에서도 모델된 늦은 본문 완성은 실제 시간에 진행시킨다.
const realSetTimeout = globalThis.setTimeout.bind(globalThis);

type CloseKind = 'aborted' | 'finished';

interface BodyServer {
  origin: string;
  stallQueries: string[];
  queries: string[];
  closes: CloseKind[];
  maxConcurrent: number;
  drained: () => Promise<void>;
  /** stalled 응답이 중단 뒤에나 완성되는 늦은 본문 기록이 모두 끝날 때까지 기다린다. */
  stalledDone: () => Promise<void>;
  close: () => Promise<void>;
}

const SUCCESS_BODY = {
  web: {
    results: [
      {
        title: 'Synthetic product',
        url: 'https://example.test/about',
        description: 'Synthetic product provides reviewed notes.',
      },
    ],
  },
};

/**
 * 본문이 중간에 멈춘 검색 서버: 성공 헤더와 본문 앞부분을 먼저 보내고 나머지는 늦게 완성한다.
 * 고정된 클라이언트는 그 사이에 실제 요청을 중단하므로 완성된 성공 payload가 저장되지 않고,
 * 중단이 본문 소비에 연결되지 않은 결함은 멈춘 요청을 끝내지 못해 시나리오가 진행되지 않는다.
 */
async function startBodyServer(stallQueries: string[], body: unknown): Promise<BodyServer> {
  const fullBody = JSON.stringify(body);
  const queries: string[] = [];
  const closes: CloseKind[] = [];
  let active = 0;
  let maxConcurrent = 0;
  let idle: (() => void) | null = null;
  const lateWrites: Promise<void>[] = [];
  const server = createServer((req, res) => {
    active++;
    maxConcurrent = Math.max(maxConcurrent, active);
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const query = url.searchParams.get('q') ?? '';
    queries.push(query);
    res.on('close', () => {
      closes.push(res.writableFinished ? 'finished' : 'aborted');
      active--;
      if (active === 0) idle?.();
    });
    if (!stallQueries.includes(query)) {
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': String(fullBody.length) });
      res.end(fullBody);
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json', 'content-length': String(fullBody.length) });
    res.on('error', () => undefined);
    res.write(fullBody.slice(0, 20));
    // 50ms는 상류가 성공 본문을 늦게 완성하는 상황을 모델한 지연이며 테스트 동기화가 아니다.
    // 동기화는 drained()/stalledDone()의 명시적 대기로만 한다.
    lateWrites.push(
      new Promise<void>(
        resolve =>
          void realSetTimeout(() => {
            res.end(fullBody.slice(20));
            resolve();
          }, 50)
      )
    );
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('BodyServer port was not assigned.');
  return {
    origin: `http://127.0.0.1:${address.port}`,
    stallQueries,
    queries,
    closes,
    get maxConcurrent() {
      return maxConcurrent;
    },
    drained: async () => {
      while (active > 0) await new Promise<void>(resolve => void (idle = resolve));
    },
    stalledDone: () => Promise.all(lateWrites).then(() => undefined),
    close: () =>
      new Promise<void>(resolve => {
        // 완료된 요청의 keep-alive 소켓이 server.close()를 영원히 기다리게 하므로 먼저 끊는다.
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

/**
 * 실제 fetch를 로컬 서버로 격리하되 BraveSearchClient의 body 검증·분류는 유지한다.
 * 요청 목적지만 로컬 서버로 치환하며, stalled 응답이 클라이언트에 도착한 뒤에만 지정된 시간을 진행시킨다.
 */
function isolateBraveTransport(server: BodyServer, onStalledDispatch: () => void): void {
  transport.fetch.mockImplementation(async (url: URL, options: RequestInit) => {
    const response = await nativeFetch(new URL(`${url.pathname}${url.search}`, server.origin), options);
    const query = url.searchParams.get('q');
    if (query !== null && server.stallQueries.includes(query)) onStalledDispatch();
    return response;
  });
}
