import { hashSourceSnapshot, type ProductResearchDraftV1, type ResearchSource } from '@darun/products-domain';
import { BraveSearchClient, JOB_COMMIT_MARGIN_MS, RetryableError } from '@darun/utils-llm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductResearchService } from '../ProductResearchService';

function fixture() {
  const anchor = { sourceId: 's1', excerpt: 'Linear는 이슈 트래킹 도구입니다' };
  const payload = {
    name: 'Linear',
    nameAnchors: [anchor],
    summary: '이슈 트래킹 도구',
    summaryAnchors: [anchor],
    categoryCandidates: [],
    features: Array.from({ length: 5 }, (_, index) => ({
      name: `기능 ${index + 1}`,
      summary: `이슈 관리 ${index + 1}`,
      emoji: '✨',
      anchors: [anchor],
      scopeAnchors: [],
      sourceComparisons: [],
    })),
    tags: ['협업'],
    companyCandidate: {
      name: 'Linear 회사',
      website: 'https://linear.app/',
      anchors: [anchor],
    },
    alternativeCandidates: [],
    suggestedSlug: 'linear',
    warnings: [],
  };
  const invalid = structuredClone(payload);
  invalid.companyCandidate.anchors = [{ sourceId: 's1', excerpt: '출처에 없는 회사 설명' }];
  const job = {
    id: 'anchor-job',
    officialUrl: 'https://linear.app/',
    leaseUntil: new Date(Date.now() + 300_000),
  };
  const complete = vi.fn(async (_system: string, _user: string, _options?: { signal?: AbortSignal }) =>
    JSON.stringify(payload)
  );
  complete.mockResolvedValueOnce(JSON.stringify(invalid));
  const deps = {
    jobRepository: {
      claimJob: vi.fn().mockResolvedValue({ claimed: true, job }),
      saveSearchSnapshot: vi.fn().mockResolvedValue(true),
      completeJob: vi.fn(async (input: { result: ProductResearchDraftV1 }) => input.result),
      failJob: vi.fn().mockResolvedValue(null),
      retryJobLease: vi.fn().mockResolvedValue(null),
    },
    searchClient: {
      search: vi.fn().mockResolvedValue({
        ok: true,
        results: [
          {
            title: 'Linear 공식',
            url: 'https://linear.app/',
            description: 'Linear는 이슈 트래킹 도구입니다',
          },
        ],
      }),
    },
    llm: { getModel: vi.fn().mockResolvedValue('fixture-model'), complete },
  };
  const run = (options?: Parameters<ProductResearchService['executeResearch']>[3]) =>
    new ProductResearchService().executeResearch(
      'anchor-job',
      deps as never,
      '11111111-1111-4111-8111-111111111111',
      options
    );
  return { payload, invalid, job, deps, complete, run };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('조사 인용문 교정', () => {
  it('합성에 실패한 작업을 재시도하면 같은 출처와 검색 경고로 초안을 생성한다', async () => {
    const { payload, job, deps, complete, run } = fixture();
    type Snapshot = { sources: ResearchSource[]; hash: string; partialSearchFailure: boolean };
    const failed = { ...job, status: 'failed', searchSnapshot: undefined as Snapshot | undefined };
    const retryId = 'retry-job';
    const repository = {
      ...deps.jobRepository,
      findById: vi.fn().mockResolvedValue(failed),
      createPendingJob: vi.fn(async (input: { officialUrl: string; retryOfJobId: string }) => ({
        ...input,
        id: retryId,
      })),
    };
    deps.jobRepository.saveSearchSnapshot.mockImplementation(async ({ snapshot }: { snapshot: Snapshot }) => {
      failed.searchSnapshot = structuredClone(snapshot);
      return true;
    });
    deps.searchClient.search.mockResolvedValueOnce({ ok: false, code: 'UPSTREAM_ERROR' });
    complete.mockReset().mockResolvedValueOnce('{invalid');
    await run();
    expect(deps.jobRepository.failJob).toHaveBeenCalledTimes(1);
    expect(deps.searchClient.search).toHaveBeenCalledTimes(5);

    const service = new ProductResearchService();
    const retryDeps = { ...deps, jobRepository: repository } as never;
    const { job: retry } = await service.retryFailedResearch(job.id, retryDeps);
    repository.claimJob.mockResolvedValue({ claimed: true, job: retry });
    complete.mockResolvedValue(JSON.stringify(payload));
    const result = await service.executeResearch(retryId, retryDeps);

    expect(deps.searchClient.search).toHaveBeenCalledTimes(5);
    expect(complete).toHaveBeenCalledTimes(2);
    expect(complete.mock.calls[1]?.[1]).toEqual(complete.mock.calls[0]?.[1]);
    expect(result).toMatchObject({
      sources: [{ id: 's1', url: 'https://linear.app/', snippet: 'Linear는 이슈 트래킹 도구입니다' }],
      sourceSnapshotHash: failed.searchSnapshot?.hash,
      warnings: expect.arrayContaining(['PARTIAL_SEARCH_FAILURE']),
    });
    expect(failed.searchSnapshot?.hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('검색 응답에 강조 태그가 있어도 태그 없는 문장을 인용한 초안을 완료한다', async () => {
    const { payload, deps, complete, run } = fixture();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          web: {
            results: [
              {
                title: '<strong>Linear</strong> 공식',
                url: 'https://linear.app/',
                description: '<strong>Linear</strong>는 이슈 트래킹 도구입니다',
              },
            ],
          },
        })
      )
    );
    deps.searchClient.search.mockImplementation((query: string, count: number, signal?: AbortSignal) =>
      new BraveSearchClient(() => 'key').search(query, count, signal)
    );
    complete.mockReset().mockResolvedValue(JSON.stringify(payload));

    expect(await run()).toMatchObject({
      identity: { name: { value: 'Linear' } },
      sources: [{ title: 'Linear 공식', snippet: 'Linear는 이슈 트래킹 도구입니다' }],
    });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(deps.jobRepository.failJob).not.toHaveBeenCalled();
  });

  it.each(['재시도한 작업', '이어서 처리하는 작업'])(
    '%s이 저장된 검색 자료를 다시 쓸 때 강조 태그를 지운다',
    async reuse => {
      const { payload, job, deps, complete } = fixture();
      const source: ResearchSource = {
        id: 's1',
        title: '<strong>Linear</strong> 공식',
        url: 'https://linear.app/',
        hostname: 'linear.app',
        snippet: '<strong>Linear</strong>는 이슈 트래킹 도구입니다',
        extraSnippets: ['필터는 a < b로 <strong>비교</strong>합니다'],
        relationToInput: 'INPUT_HOST_MATCH',
      };
      const searchSnapshot = { sources: [source], hash: hashSourceSnapshot([source]), partialSearchFailure: false };
      const saved = { ...job, searchSnapshot };
      const jobRepository = {
        ...deps.jobRepository,
        findById: vi.fn().mockResolvedValue({ ...saved, id: 'failed-job', status: 'failed' }),
      };
      jobRepository.claimJob.mockResolvedValue({
        claimed: true,
        job: reuse === '재시도한 작업' ? { ...job, retryOfJobId: 'failed-job' } : saved,
      });
      complete.mockReset().mockResolvedValue(JSON.stringify(payload));

      const result = await new ProductResearchService().executeResearch(job.id, { ...deps, jobRepository } as never);

      const cleaned = {
        ...source,
        title: 'Linear 공식',
        snippet: 'Linear는 이슈 트래킹 도구입니다',
        extraSnippets: ['필터는 a < b로 비교합니다'],
      };
      expect(result).toMatchObject({ sources: [cleaned], sourceSnapshotHash: hashSourceSnapshot([cleaned]) });
      expect(deps.searchClient.search).not.toHaveBeenCalled();
      expect(complete).toHaveBeenCalledTimes(1);
    }
  );

  it('저장된 검색 자료를 다시 쓸 때 하위 호스트의 분류와 근거 표시를 맞춘다', async () => {
    const { payload, job, deps, complete, run } = fixture();
    const source: ResearchSource = {
      id: 's1',
      title: 'Linear 도움말',
      url: 'https://support.linear.app/',
      hostname: 'support.linear.app',
      snippet: 'Linear는 이슈 트래킹 도구입니다',
      extraSnippets: [],
      relationToInput: 'EXTERNAL',
    };
    const searchSnapshot = { sources: [source], hash: hashSourceSnapshot([source]), partialSearchFailure: false };
    deps.jobRepository.claimJob.mockResolvedValue({
      claimed: true,
      job: { ...job, officialUrl: 'https://www.linear.app/', searchSnapshot },
    });
    complete.mockReset().mockResolvedValue(JSON.stringify(payload));

    const result = await run();

    expect(result).toMatchObject({
      identity: { name: { evidenceType: 'INPUT_HOST' } },
      sources: [{ relationToInput: 'INPUT_HOST_MATCH' }],
      sourceSnapshotHash: searchSnapshot.hash,
    });
    expect(result).toHaveProperty('warnings', expect.not.arrayContaining(['NO_INPUT_HOST_SOURCES']));
  });

  it('검색 근거 저장이 실패하면 내부 오류를 작업에 저장하지 않고 합성을 시작하기 전에 재시도한다', async () => {
    const { deps, complete, run } = fixture();
    deps.jobRepository.saveSearchSnapshot.mockRejectedValue(new Error('UPDATE failed with snapshot and lease'));

    await run();

    expect(complete).not.toHaveBeenCalled();
    expect(deps.jobRepository.completeJob).not.toHaveBeenCalled();
    expect(deps.jobRepository.retryJobLease).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ errorCode: 'RETRY_EXHAUSTED', errorMessage: '검색 근거를 저장하지 못했습니다.' })
    );
  });

  it.each(['companyCandidate.anchors', 'features[4].anchors'])(
    '%s 불일치 뒤 같은 검색 근거와 실패 필드로 재생성하고 검증된 초안을 저장한다',
    async field => {
      const { payload, invalid, deps, complete, run } = fixture();
      if (field === 'features[4].anchors') {
        invalid.companyCandidate = payload.companyCandidate;
        invalid.features[4]!.anchors = [{ sourceId: 's1', excerpt: '출처에 없는 다섯 번째 기능' }];
      }
      complete.mockReset().mockResolvedValueOnce(JSON.stringify(invalid)).mockResolvedValue(JSON.stringify(payload));

      const result = await run();

      expect(complete).toHaveBeenCalledTimes(2);
      expect(deps.searchClient.search).toHaveBeenCalledTimes(5);
      const firstPrompt = complete.mock.calls[0]![1];
      const correctionPrompt = complete.mock.calls[1]![1];
      expect(correctionPrompt).toContain(firstPrompt.split('\n반드시')[0]!);
      expect(correctionPrompt).toContain(field);
      expect(result).toMatchObject({
        companyCandidate: payload.companyCandidate,
        features: payload.features,
        sources: [
          {
            id: 's1',
            url: 'https://linear.app/',
            snippet: 'Linear는 이슈 트래킹 도구입니다',
          },
        ],
        model: 'fixture-model',
      });
      expect(deps.jobRepository.completeJob).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          jobId: 'anchor-job',
          leaseToken: '11111111-1111-4111-8111-111111111111',
          result,
        })
      );
      expect(deps.jobRepository.failJob).not.toHaveBeenCalled();
      expect(deps.jobRepository.retryJobLease).not.toHaveBeenCalled();
    }
  );

  it.each(['companyCandidate', 'alternativeCandidates', 'features'] as const)(
    '교정 후에도 %s의 인용문이 출처에 없으면 그 항목만 빼고 조사를 완료한다',
    async field => {
      const { payload, deps, complete, run } = fixture();
      const anchors = [{ sourceId: 's1', excerpt: '출처에 없는 설명' }];
      const broken =
        field === 'features'
          ? { features: [...payload.features.slice(0, 4), { ...payload.features[4], anchors }] }
          : field === 'companyCandidate'
            ? { companyCandidate: { ...payload.companyCandidate, anchors } }
            : { alternativeCandidates: [{ name: 'Jira', website: null, anchors }] };
      complete.mockReset().mockResolvedValue(JSON.stringify({ ...payload, ...broken }));

      const result = await run();

      expect(complete).toHaveBeenCalledTimes(2);
      expect(result).toMatchObject({
        identity: { name: { value: 'Linear' } },
        features: payload.features.slice(0, field === 'features' ? 4 : 5),
        companyCandidate: field === 'companyCandidate' ? null : payload.companyCandidate,
        alternativeCandidates: [],
        warnings: expect.arrayContaining([
          {
            companyCandidate: 'OMITTED_COMPANY:1',
            alternativeCandidates: 'OMITTED_ALTERNATIVE:1',
            features: 'OMITTED_FEATURE:1',
          }[field],
        ]),
      });
      expect(JSON.stringify(result)).not.toContain('출처에 없는 설명');
      expect(deps.jobRepository.failJob).not.toHaveBeenCalled();
    }
  );

  it.each([
    ['새 조사', '출처에 없는 인용문', { anchors: [{ sourceId: 's1', excerpt: '출처에 없는 기능' }] }, 2],
    ['기능 재조사', '출처에 없는 인용문', { anchors: [{ sourceId: 's1', excerpt: '출처에 없는 기능' }] }, 2],
    ['새 조사', '너무 긴 요약', { summary: '가'.repeat(256) }, 1],
    ['기능 재조사', '너무 긴 요약', { summary: '가'.repeat(256) }, 1],
  ])(
    '%s에서 모든 기능이 %s 때문에 빠지면 같은 근거로 재시도할 수 있게 실패로 끝낸다',
    async (kind, _reason, broken, calls) => {
      const { payload, job, deps, complete, run } = fixture();
      if (kind === '기능 재조사') Object.assign(job, { refreshProductId: 'product-1' });
      const features = payload.features.map(feature => ({ ...feature, ...broken }));
      complete.mockReset().mockResolvedValue(JSON.stringify({ ...payload, features }));

      await run();

      expect(complete).toHaveBeenCalledTimes(calls);
      expect(deps.jobRepository.failJob).toHaveBeenCalledExactlyOnceWith({
        jobId: 'anchor-job',
        leaseToken: '11111111-1111-4111-8111-111111111111',
        errorCode: 'INVALID_GENERATION',
        errorMessage: '조사한 기능 5개가 모두 검증을 통과하지 못했습니다.',
      });
      expect(deps.jobRepository.completeJob).not.toHaveBeenCalled();
    }
  );

  it('모델이 기능을 찾지 못했다고 답하면 기능 없이 완료한다', async () => {
    const { payload, deps, complete, run } = fixture();
    complete.mockReset().mockResolvedValue(JSON.stringify({ ...payload, features: [] }));

    expect(await run()).toMatchObject({ features: [], warnings: expect.arrayContaining(['SPARSE_FACTS']) });
    expect(deps.jobRepository.failJob).not.toHaveBeenCalled();
  });

  it('빠지지 않은 기능이 모두 보류되면 보류 목록과 함께 완료한다', async () => {
    const { payload, deps, complete, run } = fixture();
    const [first, second] = payload.features;
    const features = [
      { ...first, sourceComparisons: [{ kind: 'UNKNOWN', anchors: [], featurePhrase: null }] },
      { ...second, summary: '가'.repeat(256) },
    ];
    complete.mockReset().mockResolvedValue(JSON.stringify({ ...payload, features }));

    expect(await run()).toMatchObject({
      features: [],
      heldFeatures: [{ name: first!.name }],
      warnings: expect.arrayContaining(['OMITTED_FEATURE:1']),
    });
    expect(deps.jobRepository.failJob).not.toHaveBeenCalled();
  });

  it('교정 후에도 이름의 인용문이 출처에 없으면 실패하며 원문을 오류에 포함하지 않는다', async () => {
    const { payload, deps, complete, run } = fixture();
    payload.nameAnchors = [{ sourceId: 's1', excerpt: '출처에 없는 이름' }];
    complete.mockReset().mockResolvedValue(JSON.stringify(payload));

    await run();

    expect(complete).toHaveBeenCalledTimes(2);
    expect(deps.jobRepository.failJob).toHaveBeenCalledExactlyOnceWith({
      jobId: 'anchor-job',
      leaseToken: '11111111-1111-4111-8111-111111111111',
      errorCode: 'INVALID_GENERATION',
      errorMessage: 'nameAnchors의 발췌가 출처에 존재하지 않습니다.',
    });
    expect(deps.jobRepository.completeJob).not.toHaveBeenCalled();
    expect(deps.jobRepository.retryJobLease).not.toHaveBeenCalled();
  });

  it('정상 첫 응답에는 추가 호출이 없다', async () => {
    const { payload, deps, complete, run } = fixture();
    complete.mockReset().mockResolvedValue(JSON.stringify(payload));
    await run();
    expect(complete).toHaveBeenCalledTimes(1);
    expect(deps.jobRepository.completeJob).toHaveBeenCalledTimes(1);
  });

  it.each(['JSON', '길이', '출처 ID'] as const)('교정 응답의 %s 오류도 전체 검증에서 거절한다', async kind => {
    const { payload, deps, complete, run } = fixture();
    if (kind === '길이') payload.name = 'x'.repeat(101);
    if (kind === '출처 ID') payload.nameAnchors = [{ sourceId: 's99', excerpt: 'Linear는 이슈' }];
    complete.mockResolvedValue(kind === 'JSON' ? '{broken}' : JSON.stringify(payload));

    await run();

    expect(complete).toHaveBeenCalledTimes(2);
    expect(deps.jobRepository.completeJob).not.toHaveBeenCalled();
    expect(deps.jobRepository.failJob).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ errorCode: 'INVALID_GENERATION' })
    );
  });

  it('인용문 불일치가 아닌 검증 오류는 교정하지 않는다', async () => {
    const { payload, deps, complete, run } = fixture();
    payload.name = '';
    complete.mockReset().mockResolvedValue(JSON.stringify(payload));
    await run();
    expect(complete).toHaveBeenCalledTimes(1);
    expect(deps.jobRepository.failJob).toHaveBeenCalledTimes(1);
    expect(deps.jobRepository.completeJob).not.toHaveBeenCalled();
  });

  it.each(['유효 응답', '불일치 응답', '예외'] as const)(
    '교정 중 caller abort 뒤 %s가 와도 terminal 상태를 기록하지 않는다',
    async kind => {
      const { payload, invalid, job, deps, complete, run } = fixture();
      const controller = new AbortController();
      complete.mockImplementation(async (_system, _user, options) => {
        expect(options?.signal).toBeInstanceOf(AbortSignal);
        controller.abort();
        expect(options?.signal?.aborted).toBe(true);
        if (kind === '예외') throw new Error('취소된 전송');
        return JSON.stringify(kind === '유효 응답' ? payload : invalid);
      });

      expect(await run({ signal: controller.signal })).toBe(job);

      expect(complete).toHaveBeenCalledTimes(2);
      expect(deps.jobRepository.completeJob).not.toHaveBeenCalled();
      expect(deps.jobRepository.failJob).not.toHaveBeenCalled();
      expect(deps.jobRepository.retryJobLease).not.toHaveBeenCalled();
    }
  );

  it.each(['deadline', 'lease'] as const)('%s 여유가 없으면 교정을 시작하거나 실패를 확정하지 않는다', async kind => {
    vi.useFakeTimers();
    const { invalid, job, deps, complete, run } = fixture();
    const boundary = Date.now() + JOB_COMMIT_MARGIN_MS + 500;
    if (kind === 'lease') job.leaseUntil = new Date(boundary);
    complete.mockReset().mockImplementation(async () => {
      vi.setSystemTime(boundary - JOB_COMMIT_MARGIN_MS);
      return JSON.stringify(invalid);
    });

    expect(await run(kind === 'deadline' ? { deadline: new Date(boundary) } : {})).toBe(job);

    expect(complete).toHaveBeenCalledTimes(1);
    expect(deps.jobRepository.completeJob).not.toHaveBeenCalled();
    expect(deps.jobRepository.failJob).not.toHaveBeenCalled();
    expect(deps.jobRepository.retryJobLease).not.toHaveBeenCalled();
  });

  it.each(['deadline', 'lease'] as const)(
    '%s에 도달한 교정은 전송을 중단하고 늦은 결과를 저장하지 않는다',
    async kind => {
      vi.useFakeTimers();
      const { payload, job, deps, complete, run } = fixture();
      const boundary = Date.now() + JOB_COMMIT_MARGIN_MS + 500;
      if (kind === 'lease') job.leaseUntil = new Date(boundary);
      let entered!: () => void;
      const enteredCorrection = new Promise<void>(resolve => (entered = resolve));
      let correctionSignal: AbortSignal | undefined;
      complete.mockImplementation(
        async (_system, _user, options) =>
          new Promise<string>(resolve => {
            correctionSignal = options?.signal;
            correctionSignal?.addEventListener('abort', () => resolve(JSON.stringify(payload)), { once: true });
            entered();
          })
      );

      const running = run(kind === 'deadline' ? { deadline: new Date(boundary) } : {});
      await enteredCorrection;
      await vi.advanceTimersByTimeAsync(500);

      expect(await running).toBe(job);
      expect(correctionSignal?.aborted).toBe(true);
      expect(complete).toHaveBeenCalledTimes(2);
      expect(deps.jobRepository.completeJob).not.toHaveBeenCalled();
      expect(deps.jobRepository.failJob).not.toHaveBeenCalled();
      expect(deps.jobRepository.retryJobLease).not.toHaveBeenCalled();
    }
  );

  it('교정은 첫 생성 뒤 남은 합성 시간만 사용한다', async () => {
    vi.useFakeTimers();
    const { invalid, deps, complete, run } = fixture();
    complete.mockReset().mockImplementationOnce(async () => {
      vi.setSystemTime(Date.now() + 600);
      return JSON.stringify(invalid);
    });
    let entered!: () => void;
    const enteredCorrection = new Promise<void>(resolve => (entered = resolve));
    let correctionSignal: AbortSignal | undefined;
    complete.mockImplementation(
      async (_system, _user, options) =>
        new Promise<string>((_resolve, reject) => {
          correctionSignal = options?.signal;
          correctionSignal?.addEventListener('abort', () => reject(new Error('전송 종료')), { once: true });
          entered();
        })
    );
    const running = run({ stageBudgetMs: 1000 });
    await enteredCorrection;
    await vi.advanceTimersByTimeAsync(399);
    expect(correctionSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await running;

    expect(correctionSignal?.aborted).toBe(true);
    expect(complete).toHaveBeenCalledTimes(2);
    expect(deps.jobRepository.completeJob).not.toHaveBeenCalled();
    expect(deps.jobRepository.retryJobLease).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ errorCode: 'LLM_UNAVAILABLE' })
    );
  });

  it('교정할 시간이 남지 않으면 추가 호출 없이 인용문이 틀린 항목만 빼고 완료한다', async () => {
    vi.useFakeTimers();
    const { invalid, deps, complete, run } = fixture();
    complete.mockReset().mockImplementation(async () => {
      vi.setSystemTime(Date.now() + 1000);
      return JSON.stringify(invalid);
    });
    expect(await run({ stageBudgetMs: 1000 })).toMatchObject({
      companyCandidate: null,
      warnings: expect.arrayContaining(['OMITTED_COMPANY:1']),
    });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(deps.jobRepository.failJob).not.toHaveBeenCalled();
  });

  it('교정 호출의 공급자 장애는 추가 교정 없이 기존 작업 재시도로 전달한다', async () => {
    const { deps, complete, run } = fixture();
    complete.mockRejectedValue(new RetryableError('합성 공급자 장애', 503));
    await run();
    expect(complete).toHaveBeenCalledTimes(2);
    expect(deps.jobRepository.completeJob).not.toHaveBeenCalled();
    expect(deps.jobRepository.failJob).not.toHaveBeenCalled();
    expect(deps.jobRepository.retryJobLease).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ errorCode: 'LLM_UNAVAILABLE' })
    );
  });
});
