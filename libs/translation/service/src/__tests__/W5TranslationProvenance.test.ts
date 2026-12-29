// @vitest-environment node

import 'reflect-metadata';
import { LlmClient, withRetry } from '@darun/utils-llm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translationJobFixture } from './translationJobFixture';

describe('Source complete translation orchestration', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([new TypeError('fetch failed'), new DOMException('Synthetic transport deadline', 'AbortError')])(
    'SDK 연결 실패 %s의 provider 예산 소진은 소유 token의 durable retry를 요청한다',
    async transportError => {
      const f = translationJobFixture();
      const fetch = vi.fn().mockRejectedValue(transportError);
      vi.stubGlobal('fetch', fetch);
      const llm = new LlmClient({
        getConfig: async () => ({
          endpoint: 'https://synthetic.invalid/v1',
          apiKey: 'synthetic-key',
          model: 'fixture',
        }),
      });
      f.provider.translateSingle.mockImplementationOnce(async () => {
        await withRetry(() => llm.completion([{ role: 'user', content: 'Synthetic input' }]), {
          maxRetries: 1,
          baseDelay: 0,
          maxDelay: 0,
        });
        throw new Error('Synthetic transport unexpectedly succeeded');
      });
      await f.service.executeTranslationJob(
        'job-1',
        { entityType: 'Magazine', entityId: 'm1' },
        { leaseToken: 'attempt-1' }
      );
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(f.repository.retryJobLease).toHaveBeenCalledExactlyOnceWith(
        'job-1',
        'attempt-1',
        transportError instanceof TypeError ? 'Connection error.' : 'Request timed out.'
      );
      expect(f.repository.completeJobLease).not.toHaveBeenCalled();
      expect(f.source.commit).not.toHaveBeenCalled();
    }
  );

  it('실제 SDK caller abort 뒤 row commit이나 durable 상태 전이를 요청하지 않는다', async () => {
    const f = translationJobFixture();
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
    f.provider.translateSingle.mockImplementationOnce(async request => {
      await withRetry(() =>
        llm.completion('fixture', [{ role: 'user', content: 'Synthetic input' }], { signal: request.signal })
      );
      throw new Error('Synthetic transport unexpectedly succeeded');
    });
    await f.service.executeTranslationJob(
      'job-1',
      { entityType: 'Magazine', entityId: 'm1' },
      {
        leaseToken: 'attempt-1',
        signal: parent.signal,
      }
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(f.repository.retryJobLease).not.toHaveBeenCalled();
    expect(f.repository.completeJobLease).not.toHaveBeenCalled();
    expect(f.source.commit).not.toHaveBeenCalled();
  });
  it.each(['Product', 'Magazine', 'ProductFeature'] as const)(
    '%s 요청을 실제 pending job으로 영속화하고 LLM은 호출하지 않는다',
    async entityType => {
      const fixture = translationJobFixture({ entityType, entityId: 'source-1' });
      const fields = entityType === 'Magazine' ? ['title', 'summary'] : ['name', 'summary'];
      const job = await fixture.service.requestTranslationJob(entityType, 'source-1', fields);
      expect(job.status).toBe('pending');
      expect(fixture.repository.findOrCreateActiveJob).toHaveBeenCalledWith(
        expect.objectContaining({ entityType, fields, entityId: 'source-1' })
      );
      expect(fixture.queue.sendJob).toHaveBeenCalledWith({ jobId: job.id, entityType, entityId: 'source-1' });
      expect(fixture.provider.translateSingle).not.toHaveBeenCalled();
    }
  );
  it('원문 읽기에 실패하면 job 등록이나 provider 호출을 하지 않는다', async () => {
    const fixture = translationJobFixture();
    fixture.source.read.mockRejectedValue(new Error('source unavailable'));
    await expect(fixture.service.requestTranslationJob('Magazine', 'm1', ['title'])).rejects.toThrow(
      'source unavailable'
    );
    expect(fixture.repository.findOrCreateActiveJob).not.toHaveBeenCalled();
  });
  it('보관된 기능의 번역 등록과 수동 재시도를 거절하고 기존 작업은 모델 호출 없이 종료한다', async () => {
    const fixture = translationJobFixture({
      entityType: 'ProductFeature',
      entityId: 'feature-1',
      fields: ['name'],
    });
    const archived = { ...fixture.snapshot, archived: true, values: [] };
    fixture.source.read.mockResolvedValue(archived);
    await expect(fixture.service.requestTranslationJob('ProductFeature', 'feature-1', ['name'])).rejects.toMatchObject({
      code: 'product-feature/archived',
    });
    await expect(fixture.service.retryProductTranslationJob('job-1')).rejects.toMatchObject({
      code: 'product-feature/archived',
    });
    expect(fixture.repository.findOrCreateActiveJob).not.toHaveBeenCalled();
    expect(fixture.queue.sendJob).not.toHaveBeenCalled();

    fixture.source.commit.mockResolvedValue('superseded');
    await fixture.service.executeTranslationJob(
      'job-1',
      { entityType: 'ProductFeature', entityId: 'feature-1' },
      { leaseToken: 'attempt-1' }
    );
    expect(fixture.provider.translateSingle).not.toHaveBeenCalled();
    expect(fixture.source.commit).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: 'job-1', leaseToken: 'attempt-1', snapshot: archived })
    );
    expect(fixture.repository.completeJobLease).not.toHaveBeenCalled();
    expect(fixture.repository.retryJobLease).not.toHaveBeenCalled();
  });
  it('하나의 field 실패는 모든 row를 버리고 실패 상태만 fencing한다', async () => {
    const fixture = translationJobFixture();
    fixture.provider.translateSingle
      .mockResolvedValueOnce({ translatedText: 'Title', sourceHash: 'bogus', model: 'test-model', promptVersion: 'v2' })
      .mockRejectedValueOnce(new Error('second field failed'));
    await fixture.service.executeTranslationJob(
      'job-1',
      { entityType: 'Magazine', entityId: 'm1' },
      { leaseToken: 'attempt-1' }
    );
    expect(fixture.source.commit).not.toHaveBeenCalled();
    expect(fixture.repository.completeJobLease).toHaveBeenCalledWith(
      'job-1',
      'attempt-1',
      'failed',
      expect.objectContaining({ error: 'second field failed' })
    );
  });
  it('provider hash 대신 server source로 rows를 만들고 완료는 source store transaction만 소유한다', async () => {
    const fixture = translationJobFixture();
    await fixture.service.executeTranslationJob(
      'job-1',
      { entityType: 'Magazine', entityId: 'm1' },
      { leaseToken: 'attempt-1' }
    );
    expect(fixture.source.commit).toHaveBeenCalledTimes(1);
    const input = fixture.source.commit.mock.calls[0]![0];
    expect(input.rows).toHaveLength(2);
    expect(input.rows[0].sourceHash).toMatch(/^[a-f\d]{64}$/);
    expect(input.rows[0].sourceHash).not.toBe('untrusted-provider-hash');
    expect(input.snapshot.sourceHash).toBe('server-snapshot');
    expect(fixture.provider.translateSingle.mock.calls.every(([request]) => request.mode === 'editorial')).toBe(true);
    expect(fixture.repository.completeJobLease).not.toHaveBeenCalled();
  });
  it('재조회 실패는 row 0건과 명시적 failed attempt로 끝난다', async () => {
    const fixture = translationJobFixture();
    fixture.source.commit.mockRejectedValue(new Error('source reread failed'));
    await fixture.service.executeTranslationJob('job-1', { entityType: 'Magazine', entityId: 'm1' });
    expect(fixture.repository.completeJobLease).toHaveBeenCalledWith(
      'job-1',
      expect.any(String),
      'failed',
      expect.objectContaining({ error: 'source reread failed' })
    );
  });
  it('상품과 기능의 ID가 같아도 각자의 원문을 번역하고 응답 순서와 무관하게 저장한다', async () => {
    const fixture = translationJobFixture({ entityType: 'Product', entityId: 'shared', fields: null });
    const values = [
      { entityType: 'Product' as const, entityId: 'shared', field: 'name', value: '상품 이름' },
      { entityType: 'Product' as const, entityId: 'shared', field: 'summary', value: '상품 요약' },
      { entityType: 'Product' as const, entityId: 'shared', field: 'description', value: '상품 본문' },
      { entityType: 'ProductFeature' as const, entityId: 'other', field: 'name', value: '다른 기능' },
      { entityType: 'ProductFeature' as const, entityId: 'other', field: 'summary', value: '다른 기능 요약' },
      { entityType: 'ProductFeature' as const, entityId: 'shared', field: 'name', value: '기능 이름' },
      { entityType: 'ProductFeature' as const, entityId: 'shared', field: 'summary', value: '기능 요약' },
    ];
    fixture.source.read.mockResolvedValue({
      ...fixture.snapshot,
      product: { name: '상품 이름', summary: '상품 요약', description: '상품 본문' },
      values,
    });
    const english = (value: string) => `English ${value}`;
    fixture.provider.translateProductBundle.mockImplementation(async request => ({
      product: {
        name: english(request.name),
        summary: english(request.summary),
        description: english(request.description),
      },
      features: request.features
        .map((feature: { id: string; name: string; summary: string }) => ({
          id: feature.id,
          name: english(feature.name),
          summary: english(feature.summary),
        }))
        .reverse(),
      model: 'test-model',
      promptVersion: 'v2',
    }));
    await fixture.service.executeTranslationJob('job-1', { entityType: 'Product', entityId: 'shared' });
    expect(fixture.provider.translateProductBundle).toHaveBeenCalledWith(
      expect.objectContaining({
        name: '상품 이름',
        features: [
          { id: 'other', name: '다른 기능', summary: '다른 기능 요약' },
          { id: 'shared', name: '기능 이름', summary: '기능 요약' },
        ],
      })
    );
    const { rows } = fixture.source.commit.mock.calls[0]![0];
    expect(rows).toMatchObject(values.map(source => ({ ...source, value: english(source.value) })));
  });
});
