import type { ResearchAnchor } from '@darun/products-domain';
import 'reflect-metadata';
import type { ProductResearchJobEntity } from '@darun/products-domain';
import { ProductResearchService } from '@darun/products-service';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as ProductResearchGraphs from '../graphs/ProductResearch';
import { ProductResearchMutationResolver, ProductResearchQueryResolver } from '../ProductResearch.resolver';

vi.mock('typedi', async importOriginal => {
  const actual = await importOriginal<typeof import('typedi')>();
  return {
    ...actual,
    Service: () => () => {},
    Inject: () => () => {},
  };
});
vi.mock('@darun/utils-apollo-server', () => ({ AuthRole: { Admin: 'Admin' } }));
vi.mock('@darun/utils-llm', () => ({
  BraveSearchClient: vi.fn(),
  LlmClient: vi.fn(),
  JOB_LEASE_MS: 300_000,
  JOB_COMMIT_MARGIN_MS: 15_000,
  JOB_MAX_ATTEMPTS: 3,
  isAbortError: (error: unknown) => error instanceof Error && error.name === 'AbortError',
  isRetryableError: (error: unknown) => error instanceof Error && error.name === 'RetryableError',
  withAbortableStage: vi.fn(),
}));
vi.mock('@darun/translation-service', () => ({ LlmSettingService: vi.fn() }));
vi.mock('type-graphql', () => {
  const dummyDecorator = () => () => {};
  return {
    Arg: dummyDecorator,
    Authorized: dummyDecorator,
    Field: dummyDecorator,
    ID: 'ID',
    InputType: dummyDecorator,
    Int: 'Int',
    GraphQLISODateTime: 'Date',
    Mutation: dummyDecorator,
    ObjectType: dummyDecorator,
    Query: dummyDecorator,
    Resolver: dummyDecorator,
  };
});

function jobEntity(overrides: Partial<ProductResearchJobEntity> = {}): ProductResearchJobEntity {
  return {
    id: 'job-1',
    requestKey: 'e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c',
    officialUrl: 'https://linear.app/',
    status: 'completed',
    stage: null,
    errorCode: null,
    errorMessage: null,
    result: null,
    sourceSnapshotHash: null,
    promptVersion: null,
    model: null,
    leaseToken: null,
    leaseUntil: null,
    attemptCount: 1,
    materializedProductId: null,
    appliedAt: null,
    createdAt: new Date('2026-10-10T00:00:00Z'),
    updatedAt: new Date('2026-10-10T00:00:00Z'),
    ...overrides,
  };
}

describe('ProductResearchMutationResolver', () => {
  const requestResearch = vi.fn();
  const retryFailedResearch = vi.fn();
  const executeResearch = vi.fn();
  const materializeReviewedProduct = vi.fn();
  const sendJob = vi.fn();
  const findById = vi.fn();

  function createResolver(
    researchService: Pick<ProductResearchService, 'requestResearch' | 'retryFailedResearch' | 'executeResearch'> = {
      requestResearch,
      retryFailedResearch,
      executeResearch,
    }
  ) {
    return new ProductResearchMutationResolver(
      { findById } as never,
      {} as never,
      {} as never,
      researchService as never,
      { materializeReviewedProduct } as never,
      { sendJob } as never,
      {} as never,
      { getBraveApiKey: vi.fn().mockResolvedValue(null) } as never
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('queues a new research job via SQS when available', async () => {
    const job = jobEntity({ status: 'pending' });
    requestResearch.mockResolvedValueOnce({ job, queued: true });
    sendJob.mockResolvedValueOnce(true);
    const resolver = createResolver();
    // Avoid building real LLM/search clients in this unit test.
    vi.spyOn(resolver as unknown as { buildDeps: () => Promise<never> }, 'buildDeps').mockResolvedValueOnce(
      {} as never
    );

    const result = await resolver.requestProductResearch({
      requestId: 'e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c',
      officialUrl: 'https://linear.app/',
    });
    expect(result.id).toBe('job-1');
    expect(requestResearch).toHaveBeenCalledWith(
      { requestId: 'e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c', officialUrl: 'https://linear.app/' },
      {}
    );
    expect(sendJob).toHaveBeenCalledWith({ jobId: 'job-1' });
    expect(executeResearch).not.toHaveBeenCalled();
  });

  it('keeps the existing stored URL when the resolver and service handle a request together', async () => {
    const resolver = createResolver(new ProductResearchService());
    const jobRepository = {
      findByRequestKey: vi.fn().mockResolvedValue(null),
      createPendingJob: vi.fn(async (input: { officialUrl: string }) =>
        jobEntity({ status: 'pending', officialUrl: input.officialUrl })
      ),
    };
    vi.spyOn(resolver as unknown as { buildDeps: () => Promise<unknown> }, 'buildDeps').mockResolvedValueOnce({
      jobRepository,
    });
    const result = await resolver.requestProductResearch({
      requestId: 'e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c',
      officialUrl: 'https://linear.app/features///',
    });
    expect(result.officialUrl).toBe('https://linear.app/features/');
  });

  it('returns the job id even when SQS dispatch fails', async () => {
    const job = jobEntity({ status: 'pending' });
    requestResearch.mockResolvedValueOnce({ job, queued: true });
    sendJob.mockRejectedValueOnce(new Error('sqs down'));
    const resolver = createResolver();
    vi.spyOn(resolver as unknown as { buildDeps: () => Promise<never> }, 'buildDeps').mockResolvedValueOnce(
      {} as never
    );

    const result = await resolver.requestProductResearch({
      requestId: 'e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c',
      officialUrl: 'https://linear.app/',
    });
    expect(result.id).toBe('job-1');
    expect(sendJob).toHaveBeenCalledWith({ jobId: 'job-1' });
    expect(executeResearch).not.toHaveBeenCalled();
  });

  it('resends SQS for a stranded pending job on a deduped requestId', async () => {
    const stranded = jobEntity({ status: 'pending' });
    requestResearch.mockResolvedValueOnce({ job: stranded, queued: false });
    sendJob.mockResolvedValueOnce(true);
    const resolver = createResolver();
    vi.spyOn(resolver as unknown as { buildDeps: () => Promise<never> }, 'buildDeps').mockResolvedValueOnce(
      {} as never
    );

    const result = await resolver.requestProductResearch({
      requestId: 'e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c',
      officialUrl: 'https://linear.app/',
    });
    expect(result.id).toBe('job-1');
    expect(sendJob).toHaveBeenCalledWith({ jobId: 'job-1' });
  });

  it('returns the stranded pending job when resend fails', async () => {
    const stranded = jobEntity({ status: 'pending' });
    requestResearch.mockResolvedValueOnce({ job: stranded, queued: false });
    sendJob.mockRejectedValueOnce(new Error('sqs down'));
    const resolver = createResolver();
    vi.spyOn(resolver as unknown as { buildDeps: () => Promise<never> }, 'buildDeps').mockResolvedValueOnce(
      {} as never
    );

    const result = await resolver.requestProductResearch({
      requestId: 'e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c',
      officialUrl: 'https://linear.app/',
    });
    expect(result.id).toBe('job-1');
    expect(sendJob).toHaveBeenCalledWith({ jobId: 'job-1' });
  });

  it('returns the terminal job without dispatch for a deduped requestId', async () => {
    const terminal = jobEntity({ status: 'completed' });
    requestResearch.mockResolvedValueOnce({ job: terminal, queued: false });
    const resolver = createResolver();
    vi.spyOn(resolver as unknown as { buildDeps: () => Promise<never> }, 'buildDeps').mockResolvedValueOnce(
      {} as never
    );

    const result = await resolver.requestProductResearch({
      requestId: 'e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c',
      officialUrl: 'https://linear.app/',
    });
    expect(result.id).toBe('job-1');
    expect(sendJob).not.toHaveBeenCalled();
  });

  it('propagates a typed invalid-args rejection for a requestId URL mismatch without dispatch', async () => {
    const mismatch = Object.assign(new Error('요청 ID에 이미 다른 공식 URL이 연결되어 있습니다.'), {
      code: 'IDEMPOTENCY_KEY_CONFLICT',
    });
    requestResearch.mockRejectedValueOnce(mismatch);
    const resolver = createResolver();
    vi.spyOn(resolver as unknown as { buildDeps: () => Promise<never> }, 'buildDeps').mockResolvedValueOnce(
      {} as never
    );

    await expect(
      resolver.requestProductResearch({
        requestId: 'e7f8a1b2c3d4412a9b0c1d2e3f4a5b6c',
        officialUrl: 'https://notion.so/',
      })
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_CONFLICT' });
    expect(sendJob).not.toHaveBeenCalled();
  });

  it('retries a failed job as a new pending job without changing the terminal job', async () => {
    const failed = jobEntity({ id: 'job-old', status: 'failed' });
    const created = jobEntity({ id: 'job-new', status: 'pending' });
    findById.mockResolvedValueOnce(failed);
    retryFailedResearch.mockResolvedValueOnce({ job: created, deduped: false });
    sendJob.mockResolvedValueOnce(true);
    const resolver = createResolver();
    vi.spyOn(resolver as unknown as { buildDeps: () => Promise<never> }, 'buildDeps').mockResolvedValueOnce(
      {} as never
    );

    const result = await resolver.retryProductResearch('job-old', { requestId: '1234567812344abc9012345678abcdef' });
    expect(result?.id).toBe('job-new');
    expect(retryFailedResearch).toHaveBeenCalledWith('job-old', {}, '1234567812344abc9012345678abcdef');
    expect(sendJob).toHaveBeenCalledWith({ jobId: 'job-new' });
  });

  it('resends SQS for a stranded pending job when retry collides on request_key', async () => {
    const failed = jobEntity({ id: 'job-old', status: 'failed' });
    const raced = jobEntity({ id: 'job-existing', status: 'pending' });
    findById.mockResolvedValueOnce(failed);
    retryFailedResearch.mockResolvedValueOnce({ job: raced, deduped: true });
    sendJob.mockResolvedValueOnce(true);
    const resolver = createResolver();
    vi.spyOn(resolver as unknown as { buildDeps: () => Promise<never> }, 'buildDeps').mockResolvedValueOnce(
      {} as never
    );

    const result = await resolver.retryProductResearch('job-old', { requestId: 'feedfacebeef4d5e8021c0ffee123456' });
    expect(result?.id).toBe('job-existing');
    expect(sendJob).toHaveBeenCalledWith({ jobId: 'job-existing' });
  });

  it('returns the stranded pending job when retry resend fails', async () => {
    const failed = jobEntity({ id: 'job-old', status: 'failed' });
    const raced = jobEntity({ id: 'job-existing', status: 'pending' });
    findById.mockResolvedValueOnce(failed);
    retryFailedResearch.mockResolvedValueOnce({ job: raced, deduped: true });
    sendJob.mockRejectedValueOnce(new Error('sqs down'));
    const resolver = createResolver();
    vi.spyOn(resolver as unknown as { buildDeps: () => Promise<never> }, 'buildDeps').mockResolvedValueOnce(
      {} as never
    );

    const result = await resolver.retryProductResearch('job-old', { requestId: 'feedfacebeef4d5e8021c0ffee123456' });
    expect(result?.id).toBe('job-existing');
    expect(sendJob).toHaveBeenCalledWith({ jobId: 'job-existing' });
  });

  it('returns the completed job without dispatch when retried directly', async () => {
    const terminal = jobEntity({ id: 'job-done', status: 'completed' });
    findById.mockResolvedValueOnce(terminal);
    const resolver = createResolver();

    const result = await resolver.retryProductResearch('job-done');
    expect(result?.id).toBe('job-done');
    expect(sendJob).not.toHaveBeenCalled();
    expect(retryFailedResearch).not.toHaveBeenCalled();
  });

  it('propagates a typed invalid-args rejection when retry collides on a different URL without dispatch', async () => {
    const failed = jobEntity({ id: 'job-old', status: 'failed' });
    const mismatch = Object.assign(new Error('요청 ID에 이미 다른 공식 URL이 연결되어 있습니다.'), {
      code: 'IDEMPOTENCY_KEY_CONFLICT',
    });
    findById.mockResolvedValueOnce(failed);
    retryFailedResearch.mockRejectedValueOnce(mismatch);
    const resolver = createResolver();
    vi.spyOn(resolver as unknown as { buildDeps: () => Promise<never> }, 'buildDeps').mockResolvedValueOnce(
      {} as never
    );

    await expect(
      resolver.retryProductResearch('job-old', { requestId: 'feedfacebeef4d5e8021c0ffee123456' })
    ).rejects.toMatchObject({
      code: 'IDEMPOTENCY_KEY_CONFLICT',
    });
    expect(sendJob).not.toHaveBeenCalled();
  });

  it('materializes only validated reviewed products', async () => {
    materializeReviewedProduct.mockResolvedValueOnce({
      product: {
        id: 'prod-1',
        name: 'Linear',
        slug: 'linear',
        summary: '요약',
        logoUrl: 'https://linear.app/logo.png',
      },
      alreadyCreated: false,
    });
    const resolver = createResolver();
    const product = await resolver.materializeResearchedProduct({
      researchJobId: 'job-1',
      name: 'Linear',
      slug: 'linear',
      summary: '요약',
      logoUrl: 'https://linear.app/logo.png',
      officialUrl: 'https://linear.app/',
      officialUrlConfirmed: false,
      categoryIds: ['cat-1'],
      features: [],
      tags: [],
    });
    expect(materializeReviewedProduct).toHaveBeenCalledWith(
      expect.objectContaining({ researchJobId: 'job-1', slug: 'linear' })
    );
    expect(product.slug).toBe('linear');
  });
});

describe('ProductResearchGraphSchema', () => {
  it('exposes the request/retry input shapes without the wrapper payload type', () => {
    const { RequestProductResearchInput, RetryProductResearchInput } = ProductResearchGraphs;
    expect(new RequestProductResearchInput()).toBeTruthy();
    expect(new RetryProductResearchInput()).toBeTruthy();
    expect('RequestProductResearchPayload' in ProductResearchGraphs).toBe(false);
    expect(ProductResearchMutationResolver.prototype).toHaveProperty('requestProductResearch');
    expect(ProductResearchQueryResolver).toBeTruthy();
  });

  it('reads old research jobs with syndicated excerpts as one external evidence item', async () => {
    const repeated =
      'Linear connects project updates with their issue history so teams can review changes in assignments and due dates from a café.';
    const observation =
      'After moving a project between teams, we could still see its original assignment in the issue history.';
    const sources = ['first', 'second', 'third'].map(id => ({
      id,
      title: id,
      url: `https://${id}.example/linear`,
      hostname: `${id}.example`,
      snippet: repeated,
      extraSnippets: [observation],
      relationToInput: 'EXTERNAL' as const,
    }));
    const anchors = sources.map(({ id }, index) => ({
      sourceId: id,
      excerpt: index === 1 ? repeated.normalize('NFD') : repeated,
    }));
    const name = { value: 'Linear', anchors, evidenceType: 'MULTIPLE_EXTERNAL' as const };
    const feature = {
      name: '이력',
      summary: '변경 이력',
      emoji: '✨',
      anchors: [...anchors, { sourceId: 'second', excerpt: observation }],
      evidenceType: 'MULTIPLE_EXTERNAL' as const,
    };
    const job = jobEntity({
      result: {
        version: 1,
        originalUrl: 'https://linear.app/',
        identity: { name, suggestedSlug: 'linear' },
        summary: null,
        sources,
        features: [feature],
        tags: [],
        warnings: [],
        categoryCandidates: [],
        companyCandidate: null,
        alternativeCandidates: [],
        sourceSnapshotHash: 'stored-hash',
        promptVersion: 'research-v1',
        model: 'test-model',
      },
    });

    const resolver = new ProductResearchQueryResolver({ findById: vi.fn().mockResolvedValue(job) } as never);
    const graph = await resolver.productResearchJob(job.id);
    expect(graph?.result?.name).toMatchObject({ value: 'Linear', anchors, evidenceType: 'SINGLE_EXTERNAL' });
    expect(graph?.result?.features[0]).toMatchObject(feature);
    expect(graph?.result?.sources).toEqual(sources);
    expect(graph?.result?.sourceSnapshotHash).toBe('stored-hash');
    expect(job.result?.identity.name.evidenceType).toBe('MULTIPLE_EXTERNAL');
  });

  it('maps reference-only candidates and reads scope evidence from new and legacy research results', () => {
    const feature = {
      name: 'CSV 내보내기',
      summary: 'CSV 내보내기를 지원합니다',
      emoji: '✨',
      anchors: [{ sourceId: 's1', excerpt: 'CSV 내보내기' }],
      evidenceType: 'INPUT_HOST' as const,
    };
    const scopeAnchors = [
      {
        sourceId: 's1',
        excerpt: '웹 Pro 플랜에서만 CSV 내보내기를 지원합니다',
        productScope: 'UNCONFIRMED' as const,
      },
    ];
    const comparisons = [
      {
        kind: 'CONFLICT' as const,
        anchors: [
          { sourceId: 's1', excerpt: 'Pro는 CSV를 무료로 내보냅니다', productScope: 'TARGET' as const },
          { sourceId: 's2', excerpt: 'Pro에서 CSV 내보내기는 유료입니다', productScope: 'TARGET' as const },
        ] as [ResearchAnchor, ResearchAnchor],
      },
    ];
    const graph = ProductResearchGraphs.toProductResearchJobGraph(
      jobEntity({
        status: 'completed',
        result: {
          version: 1,
          originalUrl: 'https://linear.app/',
          identity: {
            name: { value: 'Linear', anchors: [{ sourceId: 's1', excerpt: 'Linear' }], evidenceType: 'INPUT_HOST' },
            suggestedSlug: 'linear',
          },
          summary: null,
          categoryCandidates: [{ categoryId: 'cat-1', reason: '후보' }],
          features: [
            { ...feature, scopeAnchors, sourceComparisons: comparisons },
            { ...feature, name: '이전 제안' },
          ],
          tags: [],
          companyCandidate: { name: 'Linear Inc', anchors: [{ sourceId: 's1', excerpt: 'Linear' }] },
          alternativeCandidates: [{ name: 'Asana', anchors: [{ sourceId: 's1', excerpt: 'Linear' }] }],
          sources: [],
          warnings: [],
          sourceSnapshotHash: 'hash',
          promptVersion: 'research-v1',
          model: 'test-model',
        },
      })
    );
    expect(graph.result?.companyCandidate?.name).toBe('Linear Inc');
    expect(graph.result?.alternativeCandidates).toHaveLength(1);
    expect(graph.result?.categoryCandidates).toHaveLength(1);
    expect(graph.result?.features.map(item => item.scopeAnchors)).toEqual([scopeAnchors, null]);
    expect(graph.result?.features.map(item => item.sourceComparisons)).toEqual([comparisons, null]);
  });
});
