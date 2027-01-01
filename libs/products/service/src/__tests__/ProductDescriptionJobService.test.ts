// @vitest-environment node

import type { ProductDescriptionJobEntity, ProductDescriptionJobRepository } from '@darun/products-domain';
import { LlmClient, RetryableError, withRetry } from '@darun/utils-llm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductDescriptionJobService } from '../ProductDescriptionJobService';

function fixture(status: ProductDescriptionJobEntity['status'] = 'pending') {
  const job: ProductDescriptionJobEntity = {
    id: 'old-job',
    productId: 'product',
    status,
    createdAt: new Date(),
    updatedAt: new Date(),
    candidateHtml: '<p>Human candidate</p>',
    error: 'Earlier provider failure',
    appliedAt: new Date('2026-09-01'),
  };
  const repository = {
    createJob: vi
      .fn()
      .mockResolvedValue({ ...job, id: 'new-job', status: 'pending', candidateHtml: null, appliedAt: null }),
    findJobById: vi.fn().mockResolvedValue(job),
    findCandidateHtmlByJobId: vi.fn().mockResolvedValue(job.candidateHtml),
    findJobs: vi.fn().mockResolvedValue([job]),
    findJobPage: vi.fn(),
    claimJobLease: vi.fn().mockResolvedValue({ ...job, status: 'in_progress', leaseToken: 'attempt' }),
    completeJobLease: vi.fn().mockResolvedValue(null),
    retryJobLease: vi.fn().mockResolvedValue(null),
    findRecoverableJobs: vi.fn().mockResolvedValue([job]),
  };
  const candidate = {
    candidateHtml: '<p>Generated</p>',
    candidateDocument: { intro: { text: 'Intro', evidenceRefs: [] } },
    reviewSnapshot: {
      version: 1,
      baseDescriptionHtml: '<p>Generated from this text.</p>',
      evidence: { productId: 'product', productName: 'Before', items: [] },
    },
    evidenceHash: 'evidence',
    evidenceHashVersion: 'v2',
    baseDescriptionHash: 'base',
    writerModel: 'fixture-model',
    reviewerModel: 'fixture-model',
    writerPromptVersion: 'writer',
    reviewerPromptVersion: 'reviewer',
    rendererVersion: 'renderer',
    omissions: { paragraphs: 0, recommendations: 0, links: 0 },
  };
  const generate = { execute: vi.fn().mockResolvedValue(candidate) };
  const product = { execute: vi.fn().mockResolvedValue({ id: 'product' }) };
  const queue = { sendJob: vi.fn().mockResolvedValue(true) };
  const service = new ProductDescriptionJobService(
    product as never,
    generate as never,
    repository as ProductDescriptionJobRepository,
    queue as never
  );
  return { job, repository, generate, product, queue, service, candidate };
}

describe('ProductDescriptionJobService durable attempts', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([new TypeError('fetch failed'), new DOMException('Synthetic transport deadline', 'AbortError')])(
    'SDK 연결 실패 %s의 provider 예산 소진은 소유 token의 durable retry를 요청한다',
    async transportError => {
      const f = fixture();
      const fetch = vi.fn().mockRejectedValue(transportError);
      vi.stubGlobal('fetch', fetch);
      const llm = new LlmClient({
        getConfig: async () => ({
          endpoint: 'https://synthetic.invalid/v1',
          apiKey: 'synthetic-key',
          model: 'fixture',
        }),
      });
      f.generate.execute.mockImplementationOnce(async () => {
        await withRetry(() => llm.completion([{ role: 'user', content: 'Synthetic input' }]), {
          maxRetries: 1,
          baseDelay: 0,
          maxDelay: 0,
        });
        return f.candidate;
      });
      await f.service.executeJob('old-job', 'product', {
        leaseToken: 'attempt',
      });
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(f.repository.retryJobLease).toHaveBeenCalledExactlyOnceWith(
        'old-job',
        'attempt',
        transportError instanceof TypeError ? 'Connection error.' : 'Request timed out.'
      );
      expect(f.repository.completeJobLease).not.toHaveBeenCalled();
    }
  );

  it('실제 SDK caller abort 뒤 durable retry나 terminal commit을 요청하지 않는다', async () => {
    const f = fixture();
    const parent = new AbortController();
    const fetch = vi.fn(async () => {
      parent.abort();
      throw new DOMException('Synthetic caller cancellation', 'AbortError');
    });
    vi.stubGlobal('fetch', fetch);
    const llm = new LlmClient({
      getConfig: async () => ({
        endpoint: 'https://synthetic.invalid/v1',
        apiKey: 'synthetic-key',
        model: 'fixture',
      }),
    });
    f.generate.execute.mockImplementationOnce(async ({ signal }: { signal: AbortSignal }) => {
      await withRetry(() => llm.completion('fixture', [{ role: 'user', content: 'Synthetic input' }], { signal }));
      return f.candidate;
    });
    await f.service.executeJob('old-job', 'product', {
      leaseToken: 'attempt',
      signal: parent.signal,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(f.repository.retryJobLease).not.toHaveBeenCalled();
    expect(f.repository.completeJobLease).not.toHaveBeenCalled();
  });
  it('passes the same canonical request key for generation and failed retry', async () => {
    const f = fixture('failed');
    const requestId = 'E7F8A1B2-C3D4-412A-9B0C-1D2E3F4A5B6C';
    await f.service.requestProductDescriptionJob({ id: 'product' }, requestId);
    await f.service.retryProductDescriptionJob('old-job', requestId);
    expect(f.repository.createJob.mock.calls.map(([input]) => input.requestKey)).toEqual([
      'request:e7f8a1b2-c3d4-412a-9b0c-1d2e3f4a5b6c',
      'request:e7f8a1b2-c3d4-412a-9b0c-1d2e3f4a5b6c',
    ]);
  });
  it('rejects malformed request IDs before reads, writes, or dispatch', async () => {
    const f = fixture('failed');
    await expect(f.service.requestProductDescriptionJob('product', 'bad key')).rejects.toMatchObject({
      code: 'product/invalid-args',
    });
    await expect(f.service.retryProductDescriptionJob('old-job', 'bad key')).rejects.toMatchObject({
      code: 'product/invalid-args',
    });
    expect(f.product.execute).not.toHaveBeenCalled();
    expect(f.repository.findJobById).not.toHaveBeenCalled();
    expect(f.repository.createJob).not.toHaveBeenCalled();
    expect(f.queue.sendJob).not.toHaveBeenCalled();
  });
  it('returns a recovered terminal job and its candidate without dispatching again', async () => {
    const f = fixture('failed');
    f.repository.createJob.mockResolvedValue({ ...f.job, status: 'completed' });
    const requestId = 'e7f8a1b2-c3d4-412a-9b0c-1d2e3f4a5b6c';
    expect(await f.service.requestProductDescriptionJob('product', requestId)).toMatchObject({
      job: { status: 'completed', candidateHtml: '<p>Human candidate</p>' },
      queued: false,
    });
    expect(await f.service.retryProductDescriptionJob('old-job', requestId)).toMatchObject({
      status: 'completed',
      queued: false,
    });
    expect(f.queue.sendJob).not.toHaveBeenCalled();
  });
  it('미존재 Product 요청은 job을 만들지 않는다', async () => {
    const f = fixture();
    f.product.execute.mockResolvedValueOnce(null);
    await expect(f.service.requestProductDescriptionJob('missing')).rejects.toThrow();
    expect(f.repository.createJob).not.toHaveBeenCalled();
  });
  it('queue 실패는 pending을 반환하고 동기 생성 대신 recovery로 재전송한다', async () => {
    const f = fixture();
    f.queue.sendJob.mockRejectedValueOnce(new Error('queue unavailable'));
    const result = await f.service.requestProductDescriptionJob({ id: 'product' });
    expect(result).toMatchObject({ job: { id: 'new-job', status: 'pending' }, queued: false });
    expect(f.generate.execute).not.toHaveBeenCalled();
    expect(await f.service.recoverInterruptedJobs()).toEqual({ recovered: 1, queued: 1 });
  });
  it('candidate 전체와 completed를 소유 token으로 한 번 전달한다', async () => {
    const f = fixture();
    await f.service.executeJob('old-job', 'product', { leaseToken: 'attempt' });
    expect(f.generate.execute).toHaveBeenCalledWith({ productId: 'product', signal: expect.any(AbortSignal) });
    expect(f.repository.completeJobLease).toHaveBeenCalledWith(
      'old-job',
      'attempt',
      'completed',
      expect.objectContaining({
        candidateHtml: '<p>Generated</p>',
        candidateDocument: JSON.stringify(f.candidate.candidateDocument),
        reviewSnapshot: f.candidate.reviewSnapshot,
        evidenceHashVersion: 'v2',
        error: null,
      })
    );
  });
  it.each([
    [{ paragraphs: 0, recommendations: 0, links: 0 }, 'AI 소개 생성이 완료되었습니다.'],
    [
      { paragraphs: 1, recommendations: 2, links: 1 },
      'AI 소개 생성이 완료되었습니다. 규칙에 맞지 않아 생성 중에 뺀 항목이 있습니다: 문단 1개, 추천 항목 2개, 링크 1개',
    ],
  ])('생성 중에 뺀 항목 %j을 완료 안내에 남긴다', async (omissions, message) => {
    const f = fixture();
    f.generate.execute.mockResolvedValue({ ...f.candidate, omissions });
    await f.service.executeJob('old-job', 'product', { leaseToken: 'attempt' });
    expect(f.repository.completeJobLease).toHaveBeenCalledWith(
      'old-job',
      'attempt',
      'completed',
      expect.objectContaining({ message })
    );
  });
  it('검토 자료 저장 오류는 내용을 가리고 기존 재시도 판단을 적용한다', async () => {
    const f = fixture();
    f.repository.completeJobLease.mockRejectedValueOnce(new RetryableError('private SQL parameter', 503));

    await f.service.executeJob('old-job', 'product', { leaseToken: 'attempt' });

    expect(f.repository.retryJobLease).toHaveBeenCalledWith('old-job', 'attempt', '소개 후보를 저장하지 못했습니다.');
    expect(f.repository.completeJobLease).toHaveBeenCalledTimes(1);
  });
  it('본문에 들어간 단어가 DB 오류를 중단이나 재시도로 바꾸지 않는다', async () => {
    const f = fixture();
    f.repository.completeJobLease.mockRejectedValueOnce(
      Object.assign(new Error('Failed query with private parameters: an aborted request with a timeout'), {
        cause: new Error('constraint violation'),
      })
    );

    await f.service.executeJob('old-job', 'product', { leaseToken: 'attempt' });

    expect(f.repository.retryJobLease).not.toHaveBeenCalled();
    expect(f.repository.completeJobLease).toHaveBeenLastCalledWith('old-job', 'attempt', 'failed', {
      error: '소개 후보를 저장하지 못했습니다.',
      message: 'AI 소개 생성에 실패했습니다.',
    });
  });
  it('중복 claim 거절은 공급자 호출을 만들지 않는다', async () => {
    const f = fixture();
    f.repository.claimJobLease.mockResolvedValueOnce(null);
    await f.service.executeJob('old-job', 'product');
    expect(f.generate.execute).not.toHaveBeenCalled();
  });
  it.each([
    [new RetryableError('upstream', 503), 'retry'],
    [new Error('invalid generation'), 'failed'],
    [new Error('stale: changed source'), 'superseded'],
  ] as const)('오류 %s는 올바른 fenced 전이를 요청한다', async (error, target) => {
    const f = fixture();
    f.generate.execute.mockRejectedValueOnce(error);
    await f.service.executeJob('old-job', 'product', { leaseToken: 'attempt' });
    if (target === 'retry') {
      expect(f.repository.retryJobLease).toHaveBeenCalledWith('old-job', 'attempt', 'upstream');
      expect(f.repository.completeJobLease).not.toHaveBeenCalled();
    } else expect(f.repository.completeJobLease).toHaveBeenCalledWith('old-job', 'attempt', target, expect.any(Object));
  });
  it('부모 중단은 실제 생성 signal로 전달되며 완료나 실패를 쓰지 않는다', async () => {
    const f = fixture();
    const parent = new AbortController();
    let observed: AbortSignal | undefined;
    f.generate.execute.mockImplementationOnce(async ({ signal }: { signal: AbortSignal }) => {
      observed = signal;
      parent.abort();
      signal.throwIfAborted();
    });
    await f.service.executeJob('old-job', 'product', { signal: parent.signal });
    expect(observed?.aborted).toBe(true);
    expect(f.repository.completeJobLease).not.toHaveBeenCalled();
    expect(f.repository.retryJobLease).not.toHaveBeenCalled();
  });
  it('수동 failed retry는 새 job을 만들고 과거 candidate/appliedAt을 보존한다', async () => {
    const f = fixture('failed');
    const before = { ...f.job };
    const retry = await f.service.retryProductDescriptionJob('old-job');
    expect(f.repository.createJob).toHaveBeenCalledWith({ productId: 'product', retryOfJobId: 'old-job' });
    expect(retry.id).toBe('new-job');
    expect(f.job).toEqual(before);
    expect(f.queue.sendJob).toHaveBeenCalledWith({ jobId: 'new-job', productId: 'product' });
  });
  it.each(['completed', 'superseded', 'in_progress'] as const)('%s 수동 retry는 거절한다', async status => {
    const f = fixture(status);
    await expect(f.service.retryProductDescriptionJob('old-job')).rejects.toThrow(/재시도할 수 없는/);
    expect(f.repository.createJob).not.toHaveBeenCalled();
  });
  it('pending 재전송과 조회는 이력을 변경하지 않는다', async () => {
    const f = fixture();
    expect((await f.service.retryProductDescriptionJob('old-job')).id).toBe('old-job');
    expect(await f.service.getJob('old-job')).toBe(f.job);
    expect(await f.service.getJobs()).toEqual([f.job]);
    expect(f.repository.createJob).not.toHaveBeenCalled();
  });
  it('queue Product identity는 DB job과 일치해야 한다', async () => {
    const f = fixture();
    await expect(f.service.executeJob('old-job', 'other-product')).rejects.toThrow(/identity mismatch/);
    expect(f.repository.claimJobLease).not.toHaveBeenCalled();
  });
});
