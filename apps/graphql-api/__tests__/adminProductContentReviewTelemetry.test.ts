import 'reflect-metadata';
import { ApolloServer, HeaderMap } from '@apollo/server';
import {
  type PostgresqlProductContentReviews,
  type PostgresqlProductUsageConditions,
  type PostgresqlVisualGuides,
  VisualGuideError,
} from '@darun/products-datasource';
import { productCategorySelectionConflict, productInvalidArgs } from '@darun/products-domain';
import type {
  AddProductScreenshot,
  CreateProduct,
  ManageCategoryDictionary,
  ManageComparisonCriteria,
  ManageScreenshotVisibleText,
  ReorderProductScreenshots,
  UpdateProductFeature,
  UpdateProductCategories,
} from '@darun/products-domain';
import {
  ProductMutationResolver,
  ProductQueryResolver,
  ProductResearchMutationResolver,
  ProductFeatureComparisonResolver,
  ProductScreenshotOrderMutationResolver,
  ScreenshotVisibleTextResolver,
} from '@darun/products-feature/server';
import { ProductResearchService } from '@darun/products-service';
import type { Drizzle } from '@darun/provider-database';
import type { AlternativeProductDescription } from '@darun/recommendation-domain';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { createSentryApolloLogPlugin, sentryRequestRedaction } from '@darun/utils-sentry';
import * as Sentry from '@sentry/node';
import { afterAll, beforeAll, expect, it, onTestFinished, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { AdminCategoryDictionaryResolver } from '../../../libs/products/feature/src/AdminCategoryDictionary.resolver';
import { AdminProductCategoriesResolver } from '../../../libs/products/feature/src/AdminProductCategories.resolver';
import { FeatureMutationResolver } from '../../../libs/products/feature/src/Feature.mutation.resolver';
import { TranslationQueryResolver } from '../../../libs/translation/feature/src/Translation.query.resolver';
import { PostgresqlCompanyCorrections } from '../src/adapters/PostgresqlCompanyCorrections';
import type { PostgresqlExistingProductCandidates } from '../src/adapters/PostgresqlExistingProductCandidates';
import type { PostgresqlTranslationSourceStore } from '../src/adapters/PostgresqlTranslationSourceStore';
import { AdminCompanyCorrectionsResolver } from '../src/app/graphql/AdminCompanyCorrections.resolver';
import { AdminProductContentReviewsResolver } from '../src/app/graphql/AdminProductContentReviews.resolver';
import { AdminProductTranslationsResolver } from '../src/app/graphql/AdminProductTranslations.resolver';
import { AdminProductUsageConditionsResolver } from '../src/app/graphql/AdminProductUsageConditions.resolver';
import { AdminProductVisibilityResolver } from '../src/app/graphql/AdminProductVisibility.resolver';
import { AdminSearchCandidatesResolver } from '../src/app/graphql/AdminSearchCandidates.resolver';
import { AdminSearchSynonymsResolver } from '../src/app/graphql/AdminSearchSynonyms.resolver';
import { ExistingProductCandidatesResolver } from '../src/app/graphql/ExistingProductCandidates.resolver';
import { MagazineQuestionsResolver } from '../src/app/graphql/MagazineQuestions.resolver';
import { ProductDiscontinuationNoticeResolver } from '../src/app/graphql/ProductDiscontinuationNotice.resolver';
import { VisualGuidesResolver } from '../src/app/graphql/VisualGuides.resolver';
import { createGraphQLDiagnostics } from '../src/app/graphqlDiagnostics';
import { CorrectCompany } from '../src/app/usecases/CorrectCompany';

const events: Sentry.Event[] = [];
let server: ApolloServer;

beforeAll(async () => {
  const resolver = new AdminProductContentReviewsResolver({
    async record({ memo, referenceUrl }) {
      throw Object.assign(new Error(`Synthetic review storage failure: ${memo} ${referenceUrl}`), {
        params: [memo, referenceUrl],
      });
    },
  } as PostgresqlProductContentReviews);
  const conditions = new AdminProductUsageConditionsResolver({
    async save({ items }) {
      throw Object.assign(new Error(`Synthetic usage conditions storage failure: ${items[0].excerpt}`), {
        params: items,
      });
    },
  } as PostgresqlProductUsageConditions);
  const order = new ProductScreenshotOrderMutationResolver({
    async execute(productId, orderedIds, expectedOrderIds, expectedCoverId) {
      throw Object.assign(
        new Error(
          `Synthetic screenshot order storage failure: ${productId} ${orderedIds.join(',')} ${expectedCoverId}`
        ),
        {
          params: { productId, orderedIds, expectedOrderIds, expectedCoverId },
        }
      );
    },
  } as ReorderProductScreenshots);
  const screenshotText = new ScreenshotVisibleTextResolver({
    async update({ visibleText, writingExamples }) {
      throw Object.assign(new Error(`합성 문구 저장 실패: ${visibleText} ${writingExamples?.[0]?.excerpt}`), {
        params: [visibleText, writingExamples],
      });
    },
  } as ManageScreenshotVisibleText);
  const candidates = new ExistingProductCandidatesResolver({
    async find(_name, officialUrl) {
      throw new Error(`Synthetic lookup failure: ${officialUrl}`);
    },
    async lookupOfficialUrl(url) {
      throw new Error(`Synthetic lookup failure: ${url}`);
    },
  } as PostgresqlExistingProductCandidates);
  const product = Object.assign(Object.create(ProductMutationResolver.prototype) as ProductMutationResolver, {
    productDescriptionJobService: {
      async requestProductDescriptionJob() {
        throw productInvalidArgs('선택한 소개 근거를 사용할 수 없습니다.');
      },
    },
    addProductScreenshotUseCase: {
      async execute({ capturedOn, appVersion, screenLocale }) {
        throw Object.assign(new Error('Synthetic screenshot storage failure'), {
          params: [capturedOn, appVersion, screenLocale],
        });
      },
    } satisfies Pick<AddProductScreenshot, 'execute'>,
    createProductUseCase: {
      async execute({ officialUrl }) {
        throw new Error(`Synthetic creation failure: ${officialUrl?.trim()}`);
      },
    } satisfies Pick<CreateProduct, 'execute'>,
    getProductUseCase: {
      async execute() {
        return { id: 'fixture-product' };
      },
    },
    updateAlternativeProductUseCase: {
      async updateDescription(
        _productId: string,
        _relationId: string,
        _version: number,
        copy: AlternativeProductDescription
      ) {
        throw Object.assign(new Error('Synthetic alternative description storage failure'), { params: copy });
      },
    },
  });
  const corrections = new AdminCompanyCorrectionsResolver(
    new CorrectCompany(
      new PostgresqlCompanyCorrections({
        transaction: () => Promise.reject(new Error('Synthetic correction storage failure')),
      } as unknown as Drizzle)
    )
  );
  const feature = new FeatureMutationResolver(
    undefined as never,
    undefined as never,
    undefined as never,
    {
      async setArchived({ note }) {
        throw new Error(`Synthetic archive storage failure: ${note?.trim()}`);
      },
    } as UpdateProductFeature
  );
  const dictionary = new AdminCategoryDictionaryResolver({
    async create(input) {
      throw new Error(`Synthetic create failure: ${JSON.stringify(input)}`);
    },
    async rename(input) {
      throw new Error(`Synthetic rename failure: ${JSON.stringify(input)}`);
    },
  } as ManageCategoryDictionary);
  const categorySelection = new AdminProductCategoriesResolver(
    undefined as never,
    undefined as never,
    {
      async execute(productId, categoryIds, expectedCategoryIds) {
        if (categoryIds.length === 0) throw productCategorySelectionConflict();
        const ids = [productId, ...categoryIds, ...expectedCategoryIds];
        throw Object.assign(new Error(`Synthetic category storage failure: ${ids.join(',')}`), { params: ids });
      },
    } as UpdateProductCategories
  );
  const comparison = new ProductFeatureComparisonResolver(
    undefined as never,
    {
      async create(input) {
        throw Object.assign(new Error(`Synthetic comparison create failure: ${JSON.stringify(input)}`), {
          params: input,
        });
      },
      async update(_id, _version, input) {
        throw Object.assign(new Error(`Synthetic comparison update failure: ${JSON.stringify(input)}`), {
          params: input,
        });
      },
    } as ManageComparisonCriteria,
    undefined as never,
    undefined as never
  );
  const translation = new AdminProductTranslationsResolver({
    async updateProductTranslationOverride({ value }) {
      throw Object.assign(new Error(`Synthetic translation storage failure: ${value?.trim()}`), { params: [value] });
    },
  } as PostgresqlTranslationSourceStore);
  const magazineFreshness = new TranslationQueryResolver(
    {} as never,
    {} as never,
    {
      async readMagazineSources(ids: string[]) {
        throw Object.assign(new Error(`Synthetic magazine freshness failure: ${ids.join(', ')}`), { params: ids });
      },
    } as never
  );
  const synonymDictionary = { revision: 1, groups: [] };
  const synonyms = new AdminSearchSynonymsResolver(
    {
      async read() {
        return synonymDictionary;
      },
      async readActive() {
        return { revision: 1, terms: [] };
      },
      async update(change) {
        const next = change(synonymDictionary);
        throw new Error(`Synthetic synonym save failure: ${next.groups[0].terms.join(' ')}`);
      },
    },
    {
      async searchWithDictionary({ query }: { query: string }) {
        throw new Error(`Synthetic synonym preview failure: ${query}`);
      },
    } as never,
    {} as never
  );
  const researchService = new ProductResearchService();
  vi.spyOn(researchService, 'requestSupplement').mockImplementation(async ({ question }) => {
    throw Object.assign(new Error(`Synthetic supplement storage failure: ${question}`), { params: [question] });
  });
  const research = Object.assign(
    Object.create(ProductResearchMutationResolver.prototype) as ProductResearchMutationResolver,
    { researchService }
  );
  const guides = new VisualGuidesResolver(
    {
      async unpublish() {
        throw new VisualGuideError('자료집을 다시 열어 주세요.', 'CONFLICT');
      },
    } as PostgresqlVisualGuides,
    undefined as never
  );
  const productSearch = Object.assign(Object.create(ProductQueryResolver.prototype) as ProductQueryResolver, {
    searchProductUseCase: {
      async execute({ query }: { query: string }) {
        throw new Error(`Synthetic lookup unavailable: ${query.trim()}`);
      },
    },
  });
  const resolvers = new Map<Function, object>([
    [ProductQueryResolver, productSearch],
    [ProductResearchMutationResolver, research],
    [AdminCategoryDictionaryResolver, dictionary],
    [AdminProductCategoriesResolver, categorySelection],
    [ProductFeatureComparisonResolver, comparison],
    [AdminProductContentReviewsResolver, resolver],
    [AdminProductUsageConditionsResolver, conditions],
    [AdminProductTranslationsResolver, translation],
    [TranslationQueryResolver, magazineFreshness],
    [
      AdminSearchCandidatesResolver,
      new AdminSearchCandidatesResolver({
        save: async (key: string) => {
          throw new Error(`Failed query: insert\nparams: ${key}`);
        },
      } as never),
    ],
    [AdminSearchSynonymsResolver, synonyms],
    [AdminProductVisibilityResolver, new AdminProductVisibilityResolver({} as never)],
    [ProductDiscontinuationNoticeResolver, new ProductDiscontinuationNoticeResolver({} as never)],
    [ExistingProductCandidatesResolver, candidates],
    [ProductMutationResolver, product],
    [AdminCompanyCorrectionsResolver, corrections],
    [FeatureMutationResolver, feature],
    [ProductScreenshotOrderMutationResolver, order],
    [ScreenshotVisibleTextResolver, screenshotText],
    [VisualGuidesResolver, guides],
    [MagazineQuestionsResolver, new MagazineQuestionsResolver({} as never)],
  ]);
  Sentry.init({
    dsn: 'https://synthetic@telemetry.invalid/1',
    defaultIntegrations: false,
    integrations: [Sentry.extraErrorDataIntegration({ depth: 5 })],
    sendClientReports: false,
    skipOpenTelemetrySetup: true,
    transport: () => ({
      send: vi.fn(async (envelope: Sentry.Envelope) => {
        for (const [header, payload] of envelope[1]) {
          if (header.type === 'event') events.push(payload as Sentry.Event);
        }
        return {};
      }),
      flush: async () => true,
    }),
    ...sentryRequestRedaction,
  });
  server = createServer({
    options: {
      resolvers: [
        AdminCategoryDictionaryResolver,
        AdminProductCategoriesResolver,
        ProductFeatureComparisonResolver,
        AdminProductContentReviewsResolver,
        AdminProductUsageConditionsResolver,
        AdminProductVisibilityResolver,
        AdminSearchCandidatesResolver,
        AdminSearchSynonymsResolver,
        AdminProductTranslationsResolver,
        TranslationQueryResolver,
        ExistingProductCandidatesResolver,
        ProductMutationResolver,
        ProductQueryResolver,
        ProductResearchMutationResolver,
        ProductDiscontinuationNoticeResolver,
        AdminCompanyCorrectionsResolver,
        FeatureMutationResolver,
        ProductScreenshotOrderMutationResolver,
        ScreenshotVisibleTextResolver,
        VisualGuidesResolver,
        MagazineQuestionsResolver,
      ],
      container: { get: target => resolvers.get(target) },
      authChecker: createAuthChecker(),
    },
    config: { playground: false, plugins: [createGraphQLDiagnostics()] },
  });
  await server.start();
});

it.each([
  { scenario: '충돌', inline: false, conflict: true },
  { scenario: '변수 저장 오류', inline: false, conflict: false },
  { scenario: '인라인 저장 오류', inline: true, conflict: false },
])('카테고리 연결 $scenario 진단은 관리자 식별자를 전송하지 않는다', async ({ inline, conflict }) => {
  const product = `private-product-${randomUUID()}`;
  const before = [`private-before-${randomUUID()}`];
  const next = conflict ? [] : [`private-next-${randomUUID()}`];
  const query = inline
    ? `mutation CategorySelectionTelemetry {
        saved: updateProductCategories(productId: ${JSON.stringify(product)}, categoryIds: ${JSON.stringify(next)},
          expectedCategoryIds: ${JSON.stringify(before)})
      }`
    : `mutation CategorySelectionTelemetry($product: ID!, $next: [ID!]!, $before: [ID!]!) {
        saved: updateProductCategories(productId: $product, categoryIds: $next, expectedCategoryIds: $before)
      }`;
  const body = { query, ...(!inline && { variables: { product, next, before } }) };
  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const response = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => [AuthRole.Admin] }),
    });
    if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(response.body.string).errors[0].extensions.code).toBe(
      conflict ? 'product/category-selection-conflict' : 'INTERNAL_SERVER_ERROR'
    );
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(conflict ? 0 : 1);
  if (!conflict) {
    expect(events[0].extra?.query).toContain('CategorySelectionTelemetry');
    expect(events[0].exception?.values?.[0].value).toContain('Synthetic category storage failure');
    for (const id of [product, ...before, ...next]) expect(JSON.stringify(events[0])).not.toContain(id);
  }
});

it('후보 대조 검색 실패 시 검색어를 요청과 예외에서 가린다', async () => {
  const term = `후보-${randomUUID()}`;
  const body = {
    query: 'query SearchCandidateProducts($query:String!){searchProducts(query:$query){id name slug}}',
    variables: { query: term },
  };
  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const result = await server.executeOperation(body, { contextValue: { getRoles: async () => [AuthRole.Admin] } });
    if (result.body.kind !== 'single') throw new Error('Expected single GraphQL result');
    expect(result.body.singleResult.errors?.[0]?.path).toEqual(['searchProducts']);
  });
  await Sentry.flush(2000);
  expect(events).toHaveLength(1);
  expect(events[0].exception?.values?.[0].value).toContain('Synthetic lookup unavailable');
  expect(JSON.stringify(events)).not.toContain(term);
});

it('후보 저장 실패 시 DB 매개변수의 정규화된 검색어도 노출하지 않는다', async () => {
  events.length = 0;
  const body = {
    query: 'mutation Save($key:String!){saveSearchCandidate(term:$key){term}}',
    variables: { key: 'Team Wiki' },
  };
  const result = await server.executeOperation(body, { contextValue: { getRoles: async () => [AuthRole.Admin] } });
  if (result.body.kind !== 'single') throw new Error('Expected single GraphQL result');
  expect(result.body.singleResult.errors?.[0]?.extensions?.code).toBe('INTERNAL_SERVER_ERROR');
  await Sentry.flush(2000);
  expect(events).toHaveLength(1);
  expect(JSON.stringify([events, result.body.singleResult])).not.toMatch(/Team Wiki|teamwiki|params:/);
});

it.each(['variables', 'inline'] as const)('검색 후보 %s 원문과 식별 키를 오류 전송에서 가린다', async encoding => {
  const term = `term-${randomUUID()}`;
  const phrase = `표현-${randomUUID()}`;
  const body =
    encoding === 'variables'
      ? {
          query: 'mutation Save($key:String!, $text:[String!]!){ saveSearchCandidate(term:$key, phrases:$text){term} }',
          variables: { key: term, text: [phrase] },
        }
      : { query: `mutation Save { saveSearchCandidate(term:"${term}", phrases:["${phrase}"]){term} }` };
  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const result = await server.executeOperation(body, { contextValue: { getRoles: async () => [] } });
    if (result.body.kind !== 'single') throw new Error('Expected single GraphQL result');
    expect(result.body.singleResult.errors?.[0]?.path).toEqual(['saveSearchCandidate']);
  });
  await Sentry.flush(2000);
  expect(events).toHaveLength(1);
  expect(JSON.stringify(events)).not.toContain(term);
  expect(JSON.stringify(events)).not.toContain(phrase);
});

it.each(['variables', 'inline'] as const)('독자 질문 %s 원문은 오류에 남지 않는다', async encoding => {
  const question = `private-${randomUUID()}`;
  const input = { magazineId: 'article', requestId: randomUUID(), question };
  const query =
    encoding === 'variables'
      ? 'mutation ReaderTelemetry($input:SubmitMagazineQuestionInput!){submitMagazineQuestion(input:$input)}'
      : `mutation ReaderTelemetry{submitMagazineQuestion(input:{magazineId:"article",requestId:"${input.requestId}",question:"${question}"})}`;
  events.length = 0;
  const result = await server.executeOperation(
    { query, variables: encoding === 'variables' ? { input } : {} },
    { contextValue: {} }
  );
  if (result.body.kind !== 'single') throw new Error('Expected single GraphQL result');
  expect(result.body.singleResult.errors?.[0]?.path).toEqual(['submitMagazineQuestion']);
  await Sentry.flush(2000);
  expect(events).toHaveLength(1);
  expect(JSON.stringify(events)).not.toContain(question);
});

it.each(['variables', 'inline'] as const)('보충 질문의 %s 입력을 오류 전송에서 가린다', async encoding => {
  const privatePrefix = `private-supplement-${randomUUID()}`;
  const question = `${privatePrefix} 내부 검토 질문 https://example.test/help?query=synthetic-ref 다시 확인할까요?`;
  const input = { question, parentJobId: 'fixture-parent', requestId: randomUUID() };
  const inline = Object.entries(input)
    .map(([field, value]) => `${field}: ${JSON.stringify(value)}`)
    .join(', ');
  const query =
    encoding === 'variables'
      ? 'mutation SupplementTelemetry($input: RequestProductResearchSupplementInput!) { requestProductResearchSupplement(input: $input) { id } }'
      : `mutation SupplementTelemetry { requestProductResearchSupplement(input: { ${inline} }) { id } }`;
  events.length = 0;
  const result = await server.executeOperation(
    { query, variables: encoding === 'variables' ? { input } : {} },
    {
      contextValue: { getRoles: async () => [AuthRole.Admin] },
    }
  );
  if (result.body.kind !== 'single') throw new Error('Expected single GraphQL result');
  expect(result.body.singleResult.errors?.[0]?.path).toEqual(['requestProductResearchSupplement']);
  await Sentry.flush(2000);
  expect(events).toHaveLength(1);
  expect(events[0]?.extra?.query).toContain('SupplementTelemetry');
  expect(JSON.stringify(events[0])).not.toContain(privatePrefix);
});

it.each(['variables', 'inline'] as const)('기능 보관 메모의 %s 입력이 오류 전송에 남지 않는다', async encoding => {
  const memo = `private-feature-${randomUUID()} 내부 메모`;
  const note = `  ${memo}\n`;
  const input = { featureId: 'feature', productId: 'product', archived: true, expectedRevision: 0, note };
  const query =
    encoding === 'variables'
      ? 'mutation FeatureArchiveTelemetry($input: SetProductFeatureArchivedInput!) { setProductFeatureArchived(input: $input) { feature { id } } }'
      : `mutation FeatureArchiveTelemetry { setProductFeatureArchived(input: { featureId: "feature", productId: "product", archived: true, expectedRevision: 0, note: ${JSON.stringify(note)} }) { feature { id } } }`;
  const body = { query, ...(encoding === 'variables' ? { variables: { input } } : {}) };
  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const response = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => [AuthRole.Admin] }),
    });
    if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(response.body.string).errors[0]).toMatchObject({
      message: 'Internal server error',
      path: ['setProductFeatureArchived'],
    });
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(1);
  expect(events[0].exception?.values?.[0].value).toContain('Synthetic archive storage failure');
  expect(JSON.stringify(events[0])).not.toContain(memo);
});

it.each(['variables', 'inline'] as const)('소개 근거 ID의 %s 입력이 오류 전송에 남지 않는다', async encoding => {
  const evidenceIds = [`link:${randomUUID()}`, `research:${randomUUID()}`];
  const input = { slug: 'fixture-slug', evidenceIds };
  const query =
    encoding === 'variables'
      ? 'mutation EvidenceTelemetry($input: GenerateProductDescriptionFromEvidenceInput!) { generateProductDescriptionFromEvidence(input: $input) { job { id } } }'
      : `mutation EvidenceTelemetry { generateProductDescriptionFromEvidence(input: { slug: "fixture-slug", evidenceIds: ${JSON.stringify(evidenceIds)} }) { job { id } } }`;
  const body = { query, ...(encoding === 'variables' ? { variables: { input } } : {}) };
  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const response = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => [AuthRole.Admin] }),
    });
    if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(response.body.string).errors[0]).toMatchObject({
      path: ['generateProductDescriptionFromEvidence'],
      extensions: { code: 'product/invalid-args' },
    });
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(1);
  for (const id of evidenceIds) expect(JSON.stringify(events[0])).not.toContain(id);
});

it('관리자 권한으로 거절된 과다 근거 ID의 진단 이벤트를 만들지 않는다', async () => {
  const query =
    'mutation OversizedEvidence($input: GenerateProductDescriptionFromEvidenceInput!) { generateProductDescriptionFromEvidence(input: $input) { job { id } } }';
  const evidenceIds = Array.from({ length: 257 }, (_, index) => `link:synthetic-${index}`);
  const body = { query, variables: { input: { slug: 'fixture-slug', evidenceIds } } };
  events.length = 0;
  const headers = new HeaderMap();
  headers.set('content-type', 'application/json');
  const response = await server.executeHTTPGraphQLRequest({
    httpGraphQLRequest: { method: 'POST', headers, search: '', body },
    context: async () => ({ getRoles: async () => [] }),
  });
  if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
  expect(JSON.parse(response.body.string).errors[0].extensions.code).toBe('UNAUTHORIZED');
  await Sentry.flush(2000);
  expect(events).toHaveLength(0);
});

it('구버전 스키마는 근거 선택 mutation을 실행하거나 입력 진단을 전송하지 않는다', async () => {
  const legacy = new ApolloServer({
    typeDefs: `
      type Query { unused: Boolean }
      input GenerateProductDescriptionInput { slug: String!, requestId: String }
      type Mutation { generateProductDescription(input: GenerateProductDescriptionInput!): Boolean }
    `,
    plugins: [createSentryApolloLogPlugin()],
  });
  const query =
    'mutation SelectEvidence($input: GenerateProductDescriptionFromEvidenceInput!) { generateProductDescriptionFromEvidence(input: $input) { job { id } } }';
  events.length = 0;
  try {
    const result = await legacy.executeOperation({
      query,
      variables: { input: { slug: 'fixture-slug', evidenceIds: [`research:${randomUUID()}`] } },
    });
    if (result.body.kind !== 'single') throw new Error('Expected single GraphQL result');
    expect(result.body.singleResult.errors?.[0]?.extensions?.code).toBe('GRAPHQL_VALIDATION_FAILED');
    await Sentry.flush(2000);
    expect(events).toHaveLength(0);
  } finally {
    await legacy.stop();
  }
});

it.each(['variables', 'inline'] as const)('공개하지 못한 대안 문구를 %s 오류 진단에서 가린다', async encoding => {
  const descriptions = {
    reasonKo: `alternative-copy-1-${randomUUID()}`,
    differenceKo: `alternative-copy-2-${randomUUID()}`,
    reasonEn: `alternative-copy-3-${randomUUID()}`,
    differenceEn: `alternative-copy-4-${randomUUID()}`,
  };
  const input = { relationId: 'fixture-relation', expectedVersion: 0, ...descriptions };
  const inline = Object.entries(input)
    .map(([field, value]) => `${field}: ${JSON.stringify(value)}`)
    .join(', ');
  const query =
    encoding === 'variables'
      ? 'mutation AlternativeDescriptionTelemetry($input: UpdateManualAlternativeDescriptionInput!) { updateManualAlternativeDescription(slug: "source", input: $input) }'
      : `mutation AlternativeDescriptionTelemetry { updateManualAlternativeDescription(slug: "source", input: { ${inline} }) }`;
  const body = { query, ...(encoding === 'variables' ? { variables: { input } } : {}) };
  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const response = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => [AuthRole.Admin] }),
    });
    if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(response.body.string).errors[0]).toMatchObject({
      message: 'Internal server error',
      path: ['updateManualAlternativeDescription'],
    });
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(1);
  expect(events[0].exception?.values?.[0].value).toContain('Synthetic alternative description storage failure');
  expect(events[0].extra?.query).toContain('AlternativeDescriptionTelemetry');
  const sent = JSON.stringify(events[0]);
  for (const value of Object.values(descriptions)) expect(sent.includes(value)).toBe(false);
});

it.each([
  ['lookup', 'variables'],
  ['lookup', 'inline'],
  ['lookup', 'default'],
  ['productsByOfficialUrl', 'inline'],
  ['productsByOfficialUrl', 'variables'],
  ['suggestOfficialUrl', 'inline'],
  ['suggestOfficialUrl', 'variables'],
  ['create', 'variables'],
  ['create', 'inline'],
  ['create', 'default'],
  ['create', 'field-default'],
] as const)('공식 URL을 %s %s 입력의 진단과 요청 사본에서 가린다', async (operation, encoding) => {
  vi.stubEnv('VOTE_IP_SALT', 'catalog-fixture');
  onTestFinished(() => {
    vi.unstubAllEnvs();
  });
  const url = `https://example.invalid/product?ticket=${randomUUID()}#${randomUUID()}`;
  const entered = ` ${url}\t`;
  const fields = 'name: "Fixture", slug: "fixture", summary: "A summary", logoUrl: "https://assets.invalid/logo"';
  const input = {
    name: 'Fixture',
    slug: 'fixture',
    summary: 'A summary',
    logoUrl: 'https://assets.invalid/logo',
    officialUrl: entered,
  };
  const literal = `{ ${fields}, officialUrl: ${JSON.stringify(entered)} }`;
  const variableDeclaration =
    operation === 'create' ? 'CreateProductInput!' : operation === 'lookup' ? 'String' : 'String!';
  const variableValue = operation === 'create' ? literal : JSON.stringify(entered);
  const declaration =
    encoding === 'inline'
      ? ''
      : encoding === 'field-default'
        ? `($url: String = ${JSON.stringify(entered)})`
        : `($value: ${variableDeclaration}${encoding === 'default' ? ` = ${variableValue}` : ''})`;
  const argument =
    encoding === 'inline'
      ? variableValue
      : encoding === 'field-default'
        ? `{ ${fields}, officialUrl: $url }`
        : '$value';
  const query =
    operation === 'lookup'
      ? `query CatalogTelemetry${declaration} { report: existingProductCandidates(officialUrl: ${argument}) { hasMore } }`
      : operation === 'create'
        ? `mutation CatalogTelemetry${declaration} { report: createProduct(input: ${argument}) { product { id } } }`
        : `${operation === 'suggestOfficialUrl' ? 'mutation' : 'query'} CatalogTelemetry${declaration} { report: ${operation}(url: ${argument}) { canSuggest } }`;
  const body = {
    query,
    ...(encoding === 'variables' ? { variables: { value: operation === 'create' ? input : entered } } : {}),
  };

  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const response = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ clientIp: '192.0.2.1', getRoles: async () => [AuthRole.Admin] }),
    });
    if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(response.body.string).errors[0].path).toEqual(['report']);
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(1);
  expect(events[0].extra?.query).toContain('CatalogTelemetry');
  expect(events[0].exception?.values?.[0].value).toContain(
    operation === 'create' ? 'Synthetic creation failure' : 'Synthetic lookup failure'
  );
  expect(events[0].request?.data).toBeUndefined();
  const serialized = JSON.stringify(events[0]);
  const fragmentless = url.split('#')[0]!;
  for (const value of [
    url,
    entered,
    fragmentless,
    encodeURIComponent(url),
    encodeURIComponent(fragmentless),
    JSON.stringify(entered).slice(1, -1),
  ]) {
    expect(serialized).not.toContain(value);
  }
});

it('공식 주소 입력의 진단 예산을 넘으면 요청 사본을 전송하지 않는다', () => {
  const query = 'query Lookup($url: String!) { result: productsByOfficialUrl(url: $url) { canSuggest } }';
  const request = { method: 'POST', data: { query, variables: { url: `https://example.org/${'a'.repeat(8193)}` } } };
  expect(sentryRequestRedaction.beforeSend({ request, message: 'Storage failure' })).toBeNull();
  expect(sentryRequestRedaction.beforeSendTransaction({ request, type: 'transaction' })).toBeNull();
});

it.each(['variables', 'inline'] as const)('기능 재조사에서 거절한 공식 URL을 %s 진단에서 가린다', async encoding => {
  const credential = `fixture-${randomUUID()}`;
  const officialUrl = `https://editor:${credential}@example.invalid/research`;
  const input = { productId: 'fixture-product', requestId: randomUUID(), officialUrl };
  const variables = encoding === 'variables';
  const declaration = variables ? '($input: RequestProductFeatureResearchInput!)' : '';
  const argument = variables
    ? '$input'
    : `{
    productId: ${JSON.stringify(input.productId)}
    requestId: ${JSON.stringify(input.requestId)}
    officialUrl: ${JSON.stringify(input.officialUrl)}
  }`;
  const body = {
    query: `mutation FeatureResearchUrlTelemetry${declaration} {
      result: requestProductFeatureResearch(input: ${argument}) { id }
    }`,
    ...(variables ? { variables: { input } } : {}),
  };
  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const response = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => [AuthRole.Admin] }),
    });
    if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(response.body.string).errors[0]).toMatchObject({
      path: ['result'],
      extensions: { code: 'product/invalid-args' },
    });
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(1);
  expect(events[0].extra?.query).toContain('FeatureResearchUrlTelemetry');
  expect(JSON.stringify(events[0])).not.toContain(credential);
});

it.each([
  ['adminCreateCategory', 'AdminCreateCategoryInput', { slug: 'prod' }],
  ['adminRenameCategory', 'AdminRenameCategoryInput', { id: 'fixture', expectedVersion: 1 }],
] as const)('실패한 %s 요청의 미저장 이름을 Sentry에 보내지 않는다', async (field, inputType, extra) => {
  const names = { labelKo: `한글-${randomUUID()}`, labelEn: `English-${randomUUID()}` };
  const body = {
    query: `mutation CategoryTelemetry($value: ${inputType}!) { ${field}(input: $value) { id } }`,
    variables: { value: { ...extra, ...names } },
  };
  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({
      ...event,
      environment: 'prod',
      release: 'category-admin-prod-123',
      request: { method: 'POST', data: body },
    }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const result = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => [AuthRole.Admin] }),
    });
    if (result.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(result.body.string).errors[0].path).toEqual([field]);
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(1);
  expect(events[0].extra?.query).toContain('CategoryTelemetry');
  expect(events[0].request?.data).toBeUndefined();
  expect(events[0].environment).toBe('prod');
  expect(events[0].release).toBe('category-admin-prod-123');
  if ('slug' in extra) expect(events[0].exception?.values?.[0].value).toContain('"slug":"[REDACTED]"');
  for (const name of Object.values(names)) expect(JSON.stringify(events[0])).not.toContain(name);
});

it.each([
  ['adminCreateComparisonCriterion', 'variables', ''],
  ['adminCreateComparisonCriterion', 'inline', ''],
  ['adminUpdateComparisonCriterion', 'variables', 'id: "fixture", expectedVersion: 0,'],
  ['adminUpdateComparisonCriterion', 'inline', 'id: "fixture", expectedVersion: 0,'],
] as const)('%s 오류의 %s 입력을 Sentry 전송 전에 가린다', async (field, encoding, args) => {
  const values = {
    labelKo: `미공개 이름 ${randomUUID()}`,
    labelEn: `Private label ${randomUUID()}`,
    definitionKo: `미공개 정의 ${randomUUID()}`,
    definitionEn: `Private definition ${randomUUID()}`,
  };
  const input = Object.entries(values)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join(', ');
  const body =
    encoding === 'variables'
      ? {
          query: `mutation CriterionTelemetry($value: ComparisonCriterionTextInput!) { ${field}(${args} input: $value) { id } }`,
          variables: { value: values },
        }
      : { query: `mutation CriterionTelemetry { ${field}(${args} input: { ${input} }) { id } }` };

  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const result = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => [AuthRole.Admin] }),
    });
    if (result.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(result.body.string).errors[0].path).toEqual([field]);
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(1);
  expect(events[0].extra?.query).toContain('CriterionTelemetry');
  expect(events[0].exception?.values?.[0].value).toContain('Synthetic comparison');
  expect(events[0].request?.data).toBeUndefined();
  for (const value of Object.values(values)) expect(JSON.stringify(events[0])).not.toContain(value);
});

afterAll(async () => {
  await server?.stop();
  await Sentry.close(2000);
});

it.each(['variables', 'inline', 'default', 'field defaults', 'overlapping defaults', 'overlapping variables'] as const)(
  '검토 기록 %s 입력을 전송 전에 가린다',
  async encoding => {
    const memo = `private-review-${randomUUID()} 한글+`;
    const referenceUrl = `https://example.invalid/reference?ticket=${randomUUID()}`;
    const input = {
      productId: 'fixture',
      expectedRevision: '7',
      requestId: randomUUID(),
      memo: `  ${memo}\n`,
      referenceUrl: ` ${referenceUrl}\t`,
    };
    const overlaps = encoding === 'overlapping defaults' || encoding === 'overlapping variables';
    const nestedVariables = encoding === 'field defaults' || encoding === 'overlapping defaults';
    const memoArgument = nestedVariables ? '$memo' : JSON.stringify(input.memo);
    const urlArgument = nestedVariables ? '$url' : JSON.stringify(input.referenceUrl);
    const literal = `{ productId: "fixture", expectedRevision: "7", requestId: "${input.requestId}", memo: ${memoArgument}, referenceUrl: ${urlArgument} }`;
    const literalInput = encoding === 'inline' || nestedVariables;
    const declaration = nestedVariables
      ? `($memo: String! = ${JSON.stringify(input.memo)}, $url: String = ${JSON.stringify(input.referenceUrl)})`
      : encoding === 'inline'
        ? ''
        : `($review: RecordAdminProductContentReviewInput!${encoding === 'default' ? ` = ${literal}` : ''})`;
    const otherVariable = nestedVariables ? '$memo' : '$review';
    const unselectedOperation = overlaps
      ? `mutation Other(${otherVariable}: ID! = 71358129) {
          reorderProductScreenshots(productId: ${otherVariable}, orderedIds: [], expectedOrderIds: [])
        }`
      : '';
    const body = {
      query: `mutation ReviewTelemetry${declaration} {
      recorded: recordAdminProductContentReview(input: ${literalInput ? literal : '$review'}) { id }
    } ${unselectedOperation}`,
      ...(overlaps && { operationName: 'ReviewTelemetry' }),
      ...((encoding === 'variables' || encoding === 'overlapping variables') && { variables: { review: input } }),
    };
    events.length = 0;
    const url = 'http://127.0.0.1:7017/graphql';

    await Sentry.withIsolationScope(async scope => {
      scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', url, data: body } }));
      const headers = new HeaderMap();
      headers.set('content-type', 'application/json');
      const response = await server.executeHTTPGraphQLRequest({
        httpGraphQLRequest: { method: 'POST', headers, search: '', body },
        context: async () => ({
          getRoles: async () => [AuthRole.Admin],
          getUserIdOrThrow: async () => 'fixture-reviewer',
        }),
      });
      if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
      expect(JSON.parse(response.body.string).errors[0]).toMatchObject({
        message: 'Internal server error',
        path: ['recorded'],
        extensions: { code: 'INTERNAL_SERVER_ERROR' },
      });
      await Sentry.flush(2000);
    });

    expect(events).toHaveLength(1);
    expect(events[0].request).toMatchObject({ method: 'POST', url });
    expect(events[0].request?.data).toBeUndefined();
    expect(events[0].extra?.query).toContain('ReviewTelemetry');
    expect(events[0].exception?.values?.[0].value).toContain('Synthetic review storage failure');
    const serialized = JSON.stringify(events[0]);
    for (const text of [input.memo, input.referenceUrl, memo, referenceUrl]) {
      expect(serialized).not.toContain(text);
      expect(serialized).not.toContain(encodeURIComponent(text));
      expect(serialized).not.toContain(JSON.stringify(text).slice(1, -1));
    }
  }
);

it.each(['variables', 'inline', 'default'] as const)('공개 자료집 초안의 %s 입력을 전송 전에 가린다', encoding => {
  const title = `아직 발행하지 않은 제목 ${randomUUID()}`;
  const reason = `미공개 선정 이유 ${randomUUID()}`;
  const slug = `private-guide-${randomUUID()}`;
  const variables = { content: { slug, title: ` ${title} `, items: [{ reason: ` ${reason}\n ` }] } };
  const literal = `{ slug: ${JSON.stringify(slug)}, title: ${JSON.stringify(variables.content.title)}, items: [{ reason: ${JSON.stringify(variables.content.items[0]?.reason)} }] }`;
  const query =
    encoding === 'inline'
      ? `mutation GuideTelemetry { saveVisualGuide(draft: ${literal}, publish: false) }`
      : `mutation GuideTelemetry($content: VisualGuideDraftInput!${encoding === 'default' ? ` = ${literal}` : ''}) { saveVisualGuide(draft: $content, publish: false) }`;
  const event = sentryRequestRedaction.beforeSend({
    request: { method: 'POST', data: { query, ...(encoding === 'variables' ? { variables } : {}) } },
    extra: { failure: `Could not save ${title}: ${reason}` },
  });
  expect(event?.extra?.['failure']).toBe('Could not save [REDACTED]: [REDACTED]');
  for (const value of [slug, title, reason]) {
    expect(JSON.stringify(event)).not.toContain(value);
  }
});

it.each(['variable', 'inline'] as const)('매거진 저장 진단에서 %s로 전달한 본문과 실사용 기록을 가린다', encoding => {
  const content = `미공개 초안 ${randomUUID()}`;
  const scope = `공개 전 실사용 범위 ${randomUUID()}`;
  const input = {
    expectedRevision: 1,
    content,
    usageRecord: { work: '합성 작업', plan: 'Pro', environment: '웹', scope },
  };
  const inline = encoding === 'inline';
  const query = inline
    ? `mutation { editMagazine(slug:"fixture", input:{expectedRevision:1, content:${JSON.stringify(content)},
    usageRecord:{work:"합성 작업",plan:"Pro",environment:"웹",scope:${JSON.stringify(scope)}}}) { magazine { id } } }`
    : 'mutation($input:EditMagazineInput!){editMagazine(slug:"fixture",input:$input){magazine{id}}}';
  const event = sentryRequestRedaction.beforeSend({
    request: { method: 'POST', data: { query, ...(!inline && { variables: { input } }) } },
    extra: { failed: `매거진 저장 실패: ${content} ${scope}` },
  });
  expect(event?.extra?.failed).toBe('매거진 저장 실패: [REDACTED] [REDACTED]');
  expect(JSON.stringify(event)).not.toContain(content);
  expect(JSON.stringify(event)).not.toContain(scope);
});

it.each([
  ['variables', true],
  ['inline', false],
  ['default', true],
] as const)('매거진 번역 상태의 %s 오류 진단에서 배치 ID를 가린다', async (encoding, admin) => {
  const entityIds = Array.from({ length: 50 }, () => randomUUID().replaceAll('-', '').slice(0, 26));
  const literal = JSON.stringify(entityIds);
  const declaration = encoding === 'inline' ? '' : `($ids: [String!]!${encoding === 'default' ? ` = ${literal}` : ''})`;
  const query = `query MagazineFreshnessTelemetry${declaration} {
    report: magazineTranslationFreshness(entityIds: ${encoding === 'inline' ? literal : '$ids'}) { status }
  }`;
  const body = { query, ...(encoding === 'variables' ? { variables: { ids: entityIds } } : {}) };

  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const response = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => (admin ? [AuthRole.Admin] : []) }),
    });
    if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(response.body.string).errors[0]).toMatchObject({
      path: ['report'],
      extensions: { code: admin ? 'INTERNAL_SERVER_ERROR' : 'UNAUTHORIZED' },
    });
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(1);
  expect(events[0].extra?.query).toContain('MagazineFreshnessTelemetry');
  expect(events[0].request?.data).toBeUndefined();
  if (admin) expect(events[0].exception?.values?.[0].value).toContain('Synthetic magazine freshness failure');
  const serialized = JSON.stringify(events[0]);
  for (const id of entityIds) expect(serialized).not.toContain(id);
});

it.each([
  ['adminVisualGuide', 'slug', '{ slug }'],
  ['adminVisualGuides', 'after', '{ next }'],
] as const)('관리자 자료집 조회 %s에서 비공개 주소를 가린다', (field, argument, result) => {
  const slug = `unpublished-guide-${randomUUID()}`;
  const requests = [
    {
      query: `query GuideSelect($value: String!) { ${field}(${argument}: $value) ${result} }`,
      variables: { value: slug },
    },
    { query: `query GuideSelect { ${field}(${argument}: "${slug}") ${result} }` },
  ];
  for (const data of requests) {
    const event = sentryRequestRedaction.beforeSend({
      request: { method: 'POST', data },
      extra: { failure: `Could not load ${slug}` },
    });
    expect(event?.extra?.['failure']).toBe('Could not load [REDACTED]');
    expect(JSON.stringify(event)).not.toContain(slug);
  }
});

it.each(['variables', 'inline', 'default'] as const)(
  '자료집 공개 중지 충돌의 %s 주소를 전송 전에 가린다',
  async encoding => {
    const slug = `unpublished-guide-${randomUUID()}`;
    const field = 'stopped: unpublishVisualGuide';
    const query =
      encoding === 'inline'
        ? `mutation GuideVisibility { ${field}(slug: ${JSON.stringify(slug)}, expectedRevision: 1) }`
        : `mutation GuideVisibility($value: String!${encoding === 'default' ? ` = ${JSON.stringify(slug)}` : ''}) {
          ${field}(slug: $value, expectedRevision: 1)
        }`;
    const body = { query, ...(encoding === 'variables' ? { variables: { value: slug } } : {}) };
    const serialized = await recordAdminMutationError(body, 'GuideVisibility', {
      path: ['stopped'],
      extensions: { code: 'CONFLICT' },
    });
    expect(events[0].extra?.query).toContain('expectedRevision: 1');
    expect(serialized).not.toContain(slug);
  }
);

it.each([
  { title: '가'.repeat(4_001) },
  { items: Array.from({ length: 25 }, () => ({ reason: '가'.repeat(3_000) })) },
  { items: Array.from({ length: 513 }, () => ({ reason: '선정 이유' })) },
])('자료집 초안의 진단 수집 한도를 넘으면 전송하지 않는다', draft => {
  const request = {
    method: 'POST',
    data: {
      query:
        'mutation GuideTelemetry($draft: VisualGuideDraftInput!) { saveVisualGuide(draft: $draft, publish: false) }',
      variables: { draft },
    },
  };
  expect(sentryRequestRedaction.beforeSend({ request })).toBeNull();
  expect(sentryRequestRedaction.beforeSendTransaction({ request, type: 'transaction' })).toBeNull();
});

it('자료집 초안의 진단 수집 한도는 한 요청의 모든 작업에 합산한다', () => {
  const query =
    'mutation GuideTelemetry($draft: VisualGuideDraftInput!) { saveVisualGuide(draft: $draft, publish: false) }';
  const drafts = ['가', '나', '다'].map(text => ({
    query,
    variables: { draft: { items: Array.from({ length: 26 }, () => ({ reason: text.repeat(1_000) })) } },
  }));
  for (const data of drafts) {
    expect(sentryRequestRedaction.beforeSend({ request: { method: 'POST', data } })).not.toBeNull();
  }
  const belowLimit = { method: 'POST', data: drafts.slice(0, 2) };
  expect(sentryRequestRedaction.beforeSend({ request: belowLimit })).not.toBeNull();
  expect(sentryRequestRedaction.beforeSendTransaction({ request: belowLimit, type: 'transaction' })).not.toBeNull();
  const request = { method: 'POST', data: drafts };
  expect(sentryRequestRedaction.beforeSend({ request })).toBeNull();
  expect(sentryRequestRedaction.beforeSendTransaction({ request, type: 'transaction' })).toBeNull();
});

it('redacts integer IDs in copied diagnostic data while preserving unrelated numbers', () => {
  const product = 71358129;
  const screenshot = 82936576;
  const request = {
    method: 'POST',
    data: {
      query: `mutation ScreenshotOrder($product: ID!, $screenshots: [ID!]!) {
        reorderProductScreenshots(productId: $product, orderedIds: $screenshots, expectedOrderIds: $screenshots)
      }`,
      variables: { product, screenshots: [screenshot] },
    },
  };
  const event = sentryRequestRedaction.beforeSend({
    request,
    extra: { product, screenshots: [screenshot], status: 17 },
  });
  expect(event?.extra).toEqual({ product: '[REDACTED]', screenshots: ['[REDACTED]'], status: 17 });
  const transaction = sentryRequestRedaction.beforeSendTransaction({
    request,
    type: 'transaction',
    contexts: { trace: { data: { product, screenshots: [screenshot], status: 17 } } },
  });
  expect(transaction?.contexts?.trace?.data).toEqual({
    product: '[REDACTED]',
    screenshots: ['[REDACTED]'],
    status: 17,
  });
});

it('drops diagnostics for malformed inline screenshot ID objects', () => {
  const request = {
    method: 'POST',
    data: {
      query: `mutation ScreenshotOrder {
        reorderProductScreenshots(
          productId: { fixture: "not an ID" }
          orderedIds: []
          expectedOrderIds: []
        )
      }`,
    },
  };
  expect(sentryRequestRedaction.beforeSend({ request })).toBeNull();
  expect(sentryRequestRedaction.beforeSendTransaction({ request, type: 'transaction' })).toBeNull();
});

it('applies the screenshot ID budget to defaults shadowed by another operation', () => {
  const request = {
    method: 'POST',
    data: {
      query: `mutation ScreenshotOrder($product: ID!) {
        reorderProductScreenshots(productId: $product, orderedIds: [], expectedOrderIds: [])
      }
      query Product($product: String! = "${'a'.repeat(8193)}") {
        productBySlug(slug: $product) { id }
      }`,
      operationName: 'ScreenshotOrder',
      variables: { product: 'fixture-product' },
    },
  };
  expect(sentryRequestRedaction.beforeSend({ request })).toBeNull();
  expect(sentryRequestRedaction.beforeSendTransaction({ request, type: 'transaction' })).toBeNull();
});

it('keeps the public coercion error and drops diagnostics for an invalid numeric ID variable', async () => {
  const query = `mutation ScreenshotOrder($product: ID!) {
    reorderProductScreenshots(productId: $product, orderedIds: [], expectedOrderIds: [])
  }`;
  const variables = { product: 71358.129 };
  events.length = 0;
  const response = await server.executeOperation(
    { query, variables },
    { contextValue: { getRoles: async () => [AuthRole.Admin] } }
  );
  if (response.body.kind !== 'single') throw new Error('Expected a single GraphQL response');
  expect(response.body.singleResult.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
  await Sentry.flush(2000);
  expect(events).toHaveLength(0);
  expect(sentryRequestRedaction.beforeSend({ request: { method: 'POST', data: { query, variables } } })).toBeNull();
});

it.each([
  {
    product: 'fixture-product',
    ordered: Array.from({ length: 256 }, (_, index) => `fixture-screen-${index}`),
    expected: ['fixture-screen'],
  },
  { product: 'a'.repeat(8193), ordered: ['fixture-screen'], expected: ['fixture-screen'] },
])('drops over-budget screenshot order diagnostics without changing the authorization error', async variables => {
  const query = `mutation ScreenshotOrder($product: ID!, $ordered: [ID!]!, $expected: [ID!]!) {
    reorderProductScreenshots(productId: $product, orderedIds: $ordered, expectedOrderIds: $expected)
  }`;
  events.length = 0;
  const response = await server.executeOperation({ query, variables }, { contextValue: { getRoles: async () => [] } });
  if (response.body.kind !== 'single') throw new Error('Expected a single GraphQL response');
  expect(response.body.singleResult.errors?.[0]?.extensions?.code).toBe('UNAUTHORIZED');
  await Sentry.flush(2000);
  expect(events).toHaveLength(0);

  const request = { method: 'POST', data: { query, variables } };
  expect(sentryRequestRedaction.beforeSend({ request, message: 'Storage failure' })).toBeNull();
  expect(sentryRequestRedaction.beforeSendTransaction({ request, type: 'transaction' })).toBeNull();
});

it.each(['variables', 'inline', 'default'] as const)('사용 조건의 %s 입력을 전송 전에 가린다', async encoding => {
  const excerpt = `private-condition-${randomUUID()} 한글+`;
  const input = {
    productId: 'fixture-product',
    items: [
      {
        statement: 'iOS 18에서 지원합니다.',
        sourceUrl: 'https://example.com/help',
        excerpt,
        checkedOn: '2026-11-28',
      },
    ],
  };
  const literal = `{ productId: "fixture-product", items: [{statement: "iOS 18에서 지원합니다.", sourceUrl: "https://example.com/help", excerpt: ${JSON.stringify(excerpt)}, checkedOn: "2026-11-28"}] }`;
  const body = {
    query: `mutation UsageConditionsTelemetry${encoding === 'inline' ? '' : `($input: SaveAdminProductUsageConditionsInput!${encoding === 'default' ? ` = ${literal}` : ''})`} {
      saved: saveAdminProductUsageConditions(input: ${encoding === 'inline' ? literal : '$input'}) { revision }
    }`,
    ...(encoding === 'variables' ? { variables: { input } } : {}),
  };
  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const response = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => [AuthRole.Admin], getUserIdOrThrow: async () => 'fixture-editor' }),
    });
    if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(response.body.string).errors[0].extensions.code).toBe('INTERNAL_SERVER_ERROR');
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(1);
  expect(events[0].extra?.query).toContain('UsageConditionsTelemetry');
  expect(events[0].exception?.values?.[0].value).toContain('Synthetic usage conditions storage failure');
  expect(JSON.stringify(events[0])).not.toContain(excerpt);
});

it.each(['variables', 'inline', 'default'] as const)('회사 정정의 %s 입력을 전송 전에 가린다', async encoding => {
  const memo = `private-correction-${randomUUID()} 한글+`;
  const referenceUrl = `https://records.example/correction?reference=${randomUUID()}`;
  const expectedLinkedProductRevision = 'a'.repeat(64);
  const input = {
    id: 'company',
    expectedVersion: 0,
    expectedLinkedProductRevision,
    name: '회사',
    type: '법인',
    address: '주소',
    memo,
    referenceUrl,
  };
  const literal = `{ id: "company", expectedVersion: 0, expectedLinkedProductRevision: "${expectedLinkedProductRevision}",
    name: "회사", type: "법인", address: "주소",
    memo: ${JSON.stringify(memo)}, referenceUrl: ${JSON.stringify(referenceUrl)} }`;
  const declaration =
    encoding === 'inline' ? '' : `($input: CorrectAdminCompanyInput!${encoding === 'default' ? ` = ${literal}` : ''})`;
  const body = {
    query: `mutation CompanyCorrectionTelemetry${declaration} {
      corrected: correctAdminCompany(input: ${encoding === 'inline' ? literal : '$input'}) { version }
    }`,
    ...(encoding === 'variables' ? { variables: { input } } : {}),
  };
  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const response = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => [AuthRole.Admin], getUserIdOrThrow: async () => 'fixture-editor' }),
    });
    if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(response.body.string).errors[0].extensions.code).toBe('INTERNAL_SERVER_ERROR');
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(1);
  expect(events[0].extra?.query).toContain('CompanyCorrectionTelemetry');
  const serialized = JSON.stringify(events[0]);
  for (const value of [memo, referenceUrl]) {
    expect(serialized.includes(value)).toBe(false);
    expect(serialized.includes(encodeURIComponent(value))).toBe(false);
  }
});

async function recordAdminMutationError(
  body: { query: string; variables?: Record<string, unknown> },
  operationName: string,
  expectedError: { message?: unknown; path?: string[]; extensions?: { code: string } }
) {
  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const response = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => [AuthRole.Admin] }),
    });
    if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(response.body.string).errors[0]).toMatchObject(expectedError);
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(1);
  expect(events[0].extra?.query).toContain(operationName);
  return JSON.stringify(events[0]);
}

it.each(['variables', 'inline', 'coercion'] as const)(
  '거절된 종료 안내의 %s 입력을 진단에서 가린다',
  async encoding => {
    const notice = {
      name: '비공개 종료 안내 초안',
      endedOn: '2042-02-31',
      officialUrl: 'https://closure.invalid/preview?private=draft',
      successorSlug: 'unconfirmed-replacement-slug',
    };
    const literal = Object.entries(notice)
      .map(([field, value]) => `${field}: ${JSON.stringify(value)}`)
      .join(', ');
    const body = {
      query: `mutation DiscontinuationTelemetry${encoding === 'inline' ? '' : '($draft: PublishDiscontinuationNoticeInput!)'} {
        rejected: publishAdminProductDiscontinuationNotice(productId: "fixture-product", expectedVersion: "0:0",
          notice: ${encoding === 'inline' ? `{ ${literal} }` : '$draft'}) { version }
      }`,
      ...(encoding === 'inline'
        ? {}
        : { variables: { draft: encoding === 'coercion' ? { ...notice, endedOn: [notice.endedOn] } : notice } }),
    };
    const serialized = await recordAdminMutationError(
      body,
      'DiscontinuationTelemetry',
      encoding === 'coercion'
        ? { message: expect.stringContaining(notice.endedOn), extensions: { code: 'BAD_USER_INPUT' } }
        : { path: ['rejected'], extensions: { code: 'BAD_USER_INPUT' } }
    );
    for (const value of Object.values(notice)) expect(serialized).not.toContain(value);
  }
);

it('스크린샷 메타데이터 입력 오류에서 변경 전 이미지 주소와 캡처 값을 가린다', async () => {
  const expectedImageUrl = `https://fixture.invalid/image.png?private=${randomUUID()}`;
  const capture = { capturedOn: '2042-12-24', appVersion: `private-build-${randomUUID()}`, screenLocale: 'x-preview' };
  const body = {
    query: `mutation ScreenshotMetadataTelemetry($input: UpdateProductScreenshotInput!) {
      updateProductScreenshot(input: $input) { screenshot { id } }
    }`,
    variables: { input: { expectedImageUrl, ...capture } },
  };
  const serialized = await recordAdminMutationError(body, 'ScreenshotMetadataTelemetry', {
    message: expect.stringContaining('"id"'),
  });
  for (const value of [expectedImageUrl, ...Object.values(capture)]) {
    expect(serialized).not.toContain(value);
  }
});

it.each(['variables', 'inline'])('스크린샷 저장 오류에서 등록할 캡처 값을 가린다 (%s)', async encoding => {
  const capture = { capturedOn: '2042-12-24', appVersion: `private-build-${randomUUID()}`, screenLocale: 'x-preview' };
  const input = { imageUrl: '/fixture.png', imageAlt: 'Fixture screenshot', ...capture };
  const literal = `{ ${Object.entries(input)
    .map(([field, value]) => `${field}: ${JSON.stringify(value)}`)
    .join(', ')} }`;
  const variables = encoding === 'variables';
  const body = {
    query: `mutation ScreenshotCreateCaptureTelemetry${variables ? '($input: AddProductScreenshotInput!)' : ''} {
      addProductScreenshot(slug: "fixture", input: ${variables ? '$input' : literal}) { screenshot { id } }
    }`,
    ...(variables ? { variables: { input } } : {}),
  };
  const serialized = await recordAdminMutationError(body, 'ScreenshotCreateCaptureTelemetry', {
    extensions: { code: 'INTERNAL_SERVER_ERROR' },
  });
  for (const value of Object.values(capture)) expect(serialized).not.toContain(value);
});

it('화면 문구 저장이 실패하면 전송한 텍스트를 진단 이벤트에서 가린다', async () => {
  const visibleText = `합성 화면 문구 ${randomUUID()}\n결제 안내`;
  const excerpt = '합성 화면 문구';
  const body = {
    query: `mutation ScreenshotVisibleTextTelemetry($input: UpdateScreenshotVisibleTextInput!) {
      saved: updateScreenshotVisibleText(input: $input) { id }
    }`,
    variables: {
      input: {
        id: 'fixture-screen',
        productId: 'fixture-product',
        expectedImageRevision: 1,
        expectedTextVersion: 0,
        visibleText,
        writingExamples: [{ intent: 'DELETE_CONFIRMATION', excerpt }],
      },
    },
  };
  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const response = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => [AuthRole.Admin] }),
    });
    if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(response.body.string).errors[0].extensions.code).toBe('INTERNAL_SERVER_ERROR');
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(1);
  expect(events[0].extra?.query).toContain('ScreenshotVisibleTextTelemetry');
  const serialized = JSON.stringify(events[0]);
  expect(serialized).not.toContain(JSON.stringify(visibleText).slice(1, -1));
  expect(serialized).not.toContain(encodeURIComponent(visibleText));
  expect(serialized).not.toContain(excerpt);
});

it.each(['필수 필드 누락', '숫자 입력'] as const)(
  '공개 상태 입력 오류(%s)에서 요청 ID와 중지 사유를 가린다',
  async kind => {
    const requestId = kind === '숫자 입력' ? 921773864 : randomUUID();
    const reason = kind === '숫자 입력' ? 816992763 : `중지 사유 ${randomUUID()}`;
    const expectedError = kind === '숫자 입력' ? 'cannot represent a non string value' : 'expectedRevision';
    const body = {
      query: `mutation VisibilityTelemetry($input: SetAdminProductVisibilityInput!) {
      setAdminProductVisibility(input: $input) { productId }
    }`,
      variables: {
        input: {
          productId: 'fixture-product',
          requestId,
          reason,
          visible: false,
          ...(kind === '숫자 입력' && { expectedRevision: '0' }),
        },
      },
    };
    events.length = 0;
    await Sentry.withIsolationScope(async scope => {
      scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
      const headers = new HeaderMap();
      headers.set('content-type', 'application/json');
      const response = await server.executeHTTPGraphQLRequest({
        httpGraphQLRequest: { method: 'POST', headers, search: '', body },
        context: async () => ({
          getRoles: async () => [AuthRole.Admin],
          getUserIdOrThrow: async () => 'fixture-editor',
        }),
      });
      if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
      expect(JSON.parse(response.body.string).errors[0].message).toContain(expectedError);
      await Sentry.flush(2000);
    });
    expect(events).toHaveLength(kind === '숫자 입력' ? 2 : 1);
    for (const event of events) {
      expect(event.exception?.values?.[0].value).toContain(expectedError);
      const sent = JSON.stringify(event);
      expect(sent).not.toContain(String(requestId));
      expect(sent).not.toContain(String(reason));
    }
  }
);

it.each([
  'variables',
  'inline',
  'integer variables',
  'integer inline',
  'integer defaults',
  'named active fragment',
] as const)('스크린샷 순서의 %s 입력을 전송 전에 가린다', async encoding => {
  const integers = encoding.startsWith('integer');
  const productId = integers ? 71358129 : `private-product-${randomUUID()}`;
  const first = integers ? 82936576 : `private-first-${randomUUID()}`;
  const second = integers ? 65184972 : `private-second-${randomUUID()}`;
  const cover = integers ? 56487219 : `private-cover-${randomUUID()}`;
  const variables = { product: productId, next: [second, first], before: [first, second], cover };
  const inline = encoding.endsWith('inline');
  const defaults = encoding.endsWith('defaults');
  const declaration = inline
    ? ''
    : `($product: ID!${defaults ? ` = ${productId}` : ''}, $next: [ID!]!${defaults ? ` = ${JSON.stringify(variables.next)}` : ''}, $before: [ID!]!${defaults ? ` = ${JSON.stringify(variables.before)}` : ''}, $cover: ID${defaults ? ` = ${cover}` : ''})`;
  const field = `saved: reorderProductScreenshots(
        productId: ${inline ? JSON.stringify(variables.product) : '$product'}
        orderedIds: ${inline ? JSON.stringify(variables.next) : '$next'}
        expectedOrderIds: ${inline ? JSON.stringify(variables.before) : '$before'}
        expectedCoverId: ${inline ? JSON.stringify(cover) : '$cover'}
      )`;
  const usesFragment = encoding === 'named active fragment';
  const body = {
    query: usesFragment
      ? `mutation ScreenshotOrderTelemetry${declaration} { ...Outer }
           fragment Outer on Mutation { ...OnOrder }
           fragment OnOrder on Mutation { ${field} }
           mutation Other { reorderProductScreenshots(productId: "fixture", orderedIds: [], expectedOrderIds: []) }`
      : `mutation ScreenshotOrderTelemetry${declaration} { ${field} }`,
    ...(usesFragment && { operationName: 'ScreenshotOrderTelemetry' }),
    ...(!inline && !defaults && { variables }),
  };

  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const response = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => [AuthRole.Admin] }),
    });
    if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(response.body.string).errors[0].extensions.code).toBe('INTERNAL_SERVER_ERROR');
    await Sentry.flush(2000);
  });

  expect(events).toHaveLength(1);
  expect(events[0].extra?.query).toContain('ScreenshotOrderTelemetry');
  expect(events[0].exception?.values?.[0].value).toContain('Synthetic screenshot order storage failure');
  const serialized = JSON.stringify(events[0]);
  for (const id of [productId, first, second, cover]) expect(serialized).not.toContain(String(id));
});

it.each(['variables', 'inline', 'default'] as const)('교정문의 %s 입력을 오류 진단에서 가린다', async encoding => {
  const draft = `translation-draft-${randomUUID()} 공개 전 문구`;
  const input = {
    productId: 'fixture',
    field: 'name',
    sourceHash: 'a'.repeat(64),
    sourceRevision: '0',
    value: `  ${draft}\n`,
  };
  const literal = Object.entries(input)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join(', ');
  const params =
    encoding === 'inline'
      ? ''
      : `($input: SaveAdminProductTranslationOverrideInput!${encoding === 'default' ? ` = { ${literal} }` : ''})`;
  const query = `mutation Correction${params} {
    correction: saveAdminProductTranslationOverride(input: ${encoding === 'inline' ? `{ ${literal} }` : '$input'})
  }`;
  const body = { query, ...(encoding === 'variables' ? { variables: { input } } : {}) };
  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const response = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => [AuthRole.Admin] }),
    });
    if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(response.body.string).errors[0]).toMatchObject({
      message: 'Internal server error',
      path: ['correction'],
    });
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(1);
  expect(events[0].exception?.values?.[0].value).toContain('Synthetic translation storage failure');
  expect(JSON.stringify(events[0])).not.toContain(draft);
});

it.each([
  { scenario: 'correction', selection: 'id name', correction: true },
  { scenario: 'translated correction', selection: 'id name', correction: true },
  { scenario: 'short correction', selection: 'id name __typename', correction: true },
  { scenario: 'same name with more fields', selection: 'id name tags { id }', correction: false },
  { scenario: 'regular search', selection: 'id name', correction: false },
])('공개 상품 검색의 $scenario 오류 진단을 기록한다', async ({ scenario, selection, correction }) => {
  const operation = scenario === 'regular search' ? 'PublicProductSearch' : 'SearchProductNamesForKeyboardCorrection';
  const translated = scenario === 'translated correction';
  const term = scenario === 'correction' || translated ? `교정 후보 ${randomUUID()}` : 'query';
  const body = {
    query: translated
      ? `query ${operation}($candidate: String!, $locale: String!) { searchProducts(query: $candidate, locale: $locale) { ${selection} } }`
      : `query ${operation}($candidate: String!) { searchProducts(query: $candidate) { ${selection} } }`,
    variables: { candidate: term, ...(translated && { locale: 'en' }) },
  };
  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const response = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => [] }),
    });
    if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(response.body.string).errors[0]).toMatchObject({
      path: ['searchProducts'],
      extensions: { code: 'INTERNAL_SERVER_ERROR' },
    });
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(1);
  const event = events[0];
  expect(event.tags?.kind).toBe('query');
  if (correction) {
    expect(event.tags?.operation).toBe('SearchProductNamesForKeyboardCorrection');
    expect(event.exception?.values?.[0].value).toBe('Keyboard correction search failed');
    expect(event.extra).toMatchObject({ query: null, variables: null });
    expect(event.request?.data).toBeUndefined();
    if (term !== 'query') expect(JSON.stringify(event)).not.toContain(term);
  } else {
    expect(event.extra?.query).toContain(`query ${operation}`);
    expect(event.extra?.variables).toEqual({ candidate: term });
    expect(event.exception?.values?.[0].value).toContain(`Synthetic lookup unavailable: ${term}`);
  }
});

it.each([
  { field: 'save', encoding: 'variables' },
  { field: 'save', encoding: 'inline' },
  { field: 'preview', encoding: 'variables' },
  { field: 'preview', encoding: 'inline' },
])('동의어 $field 요청의 $encoding 입력을 오류 진단에서 가린다', async ({ field, encoding }) => {
  const term = `private-synonym-${randomUUID()}`;
  const searchTerm = `private-preview-${randomUUID()}`;
  const draft = { terms: [term, '다른 표현'] };
  const queries = [searchTerm];
  const literal = `{ terms: ${JSON.stringify(draft.terms)} }`;
  const isInline = encoding === 'inline';
  const draftArgument = isInline ? literal : '$change';
  const searchArgument = isInline ? JSON.stringify(queries) : '$probe';
  const declaration = isInline
    ? ''
    : field === 'save'
      ? '($change: SaveAdminSearchSynonymGroupInput!)'
      : '($change: SaveAdminSearchSynonymGroupInput!, $probe: [String!]!)';
  const query =
    field === 'save'
      ? `mutation SynonymTelemetry${declaration} { reported: saveAdminSearchSynonymGroup(draft: ${draftArgument}) { revision } }`
      : `query SynonymTelemetry${declaration} { reported: adminSearchSynonymPreview(draft: ${draftArgument}, queries: ${searchArgument}) { baseRevision } }`;
  const body = {
    query,
    ...(isInline ? {} : { variables: { change: draft, ...(field === 'preview' ? { probe: queries } : {}) } }),
  };

  events.length = 0;
  await Sentry.withIsolationScope(async scope => {
    scope.addEventProcessor(event => ({ ...event, request: { method: 'POST', data: body } }));
    const headers = new HeaderMap();
    headers.set('content-type', 'application/json');
    const response = await server.executeHTTPGraphQLRequest({
      httpGraphQLRequest: { method: 'POST', headers, search: '', body },
      context: async () => ({ getRoles: async () => [AuthRole.Admin] }),
    });
    if (response.body.kind !== 'complete') throw new Error('Expected a complete GraphQL response');
    expect(JSON.parse(response.body.string).errors[0].extensions.code).toBe('INTERNAL_SERVER_ERROR');
    await Sentry.flush(2000);
  });
  expect(events).toHaveLength(1);
  expect(events[0].extra?.query).toContain('SynonymTelemetry');
  expect(events[0].exception?.values?.[0].value).toContain(`Synthetic synonym ${field} failure`);
  const logged = JSON.stringify(events[0]);
  expect(logged).not.toContain(term);
  expect(logged).not.toContain(searchTerm);
});

it.each([
  { operation: 'save variables', count: 257, length: 20 },
  { operation: 'preview inline', count: 5, length: 1800 },
  { operation: 'preview defaults', count: 257, length: 20 },
])('동의어 $operation 입력이 진단 한도를 넘으면 이벤트를 보내지 않는다', async ({ operation, count, length }) => {
  const text = Array.from({ length: count }, (_, index) => `synthetic-${index}-${'a'.repeat(length)}`);
  const draft = '{ terms: ["one", "two"] }';
  const body =
    operation === 'save variables'
      ? {
          query:
            'mutation Budget($draft: SaveAdminSearchSynonymGroupInput!) { saveAdminSearchSynonymGroup(draft: $draft) { revision } }',
          variables: { draft: { terms: text } },
        }
      : operation === 'preview defaults'
        ? {
            query: `query Budget($queries: [String!]! = ${JSON.stringify(text)}) { adminSearchSynonymPreview(draft: ${draft}, queries: $queries) { baseRevision } }`,
          }
        : {
            query: `query Budget { adminSearchSynonymPreview(draft: ${draft}, queries: ${JSON.stringify(text)}) { baseRevision } }`,
          };

  events.length = 0;
  const response = await server.executeOperation(body, { contextValue: { getRoles: async () => [] } });
  if (response.body.kind !== 'single') throw new Error('Expected one GraphQL result');
  expect(response.body.singleResult.errors?.[0].extensions?.code).toBe('UNAUTHORIZED');
  await Sentry.flush(2000);
  expect(events).toHaveLength(0);
  expect(sentryRequestRedaction.beforeSend({ request: { data: body } })).toBeNull();
});

it.each(['inline', 'variables'] as const)('플로 등록의 %s 요청 ID를 진단 전송 전에 가린다', encoding => {
  const requestId = randomUUID();
  const query =
    encoding === 'inline'
      ? `mutation RegisterFlow { createProductFlow(input: {requestId: "${requestId}"}) { flow { id } } }`
      : 'mutation RegisterFlow($input: CreateProductFlowInput!) { createProductFlow(input: $input) { flow { id } } }';
  const variables = encoding === 'variables' ? { input: { requestId } } : undefined;
  const event = sentryRequestRedaction.beforeSend({
    request: { method: 'POST', data: { query, variables } },
    extra: { query, variables, failure: `Rejected request ${requestId}` },
  });

  expect(event?.extra?.['failure']).toBe('Rejected request [REDACTED]');
  expect(JSON.stringify(event)).not.toContain(requestId);
});

it('공유 목록의 추가 권한과 검토 이유를 진단 전송 전에 가린다', () => {
  const key = randomUUID();
  const note = `내부 검토 ${randomUUID()}`;
  const query =
    'mutation Add($key:String!,$note:String!){addShortlistItem(shareToken:$key,slug:"example",shortlistReason:$note)}';
  const event = sentryRequestRedaction.beforeSend({
    request: { method: 'POST', data: { query, variables: { key, note } } },
    extra: { failure: `${key}: ${note}` },
  });
  expect(event?.extra?.['failure']).toBe('[REDACTED]: [REDACTED]');
});

it('화면 비교 묶음 제목과 목적, 라벨을 진단 전송 전에 가린다', () => {
  const title = `비공개 묶음 ${randomUUID()}`;
  const purpose = `비공개 비교 목적 ${randomUUID()}`;
  const label = `비공개 화면 라벨 ${randomUUID()}`;
  const event = sentryRequestRedaction.beforeSend({
    request: {
      method: 'POST',
      data: {
        query:
          'mutation Comparison($draft: ScreenshotComparisonDraftInput!) { saveScreenshotComparison(draft: $draft) }',
        variables: { draft: { title: ` ${title} `, purpose, items: [{ label }] } },
      },
    },
    extra: { failure: `${title}, ${purpose}, ${label}` },
  });
  expect(event?.extra?.['failure']).toBe('[REDACTED], [REDACTED], [REDACTED]');
  for (const value of [title, purpose, label]) expect(JSON.stringify(event)).not.toContain(value);
});
