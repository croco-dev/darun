import type { ProductResearchSupplementResult } from '@darun/products-domain';
import type { WebSearchResult } from '@darun/utils-llm';
import { expect, it, vi } from 'vitest';
import { ProductResearchService } from '../ProductResearchService';

const question = '모바일 앱에서 이 기능을 쓸 수 있나요?';
const sources = [
  {
    title: '모바일 지원 안내',
    url: 'https://example.com/mobile',
    description: '이 기능은 iOS 앱에서도 사용할 수 있습니다.',
  },
  {
    title: '현재 제공 환경',
    url: 'https://docs.example.net/platform',
    description: '이 기능은 데스크톱에서만 제공됩니다.',
  },
];
const matched = {
  answer: sources[0]!.description,
  unresolvedReason: null,
  anchors: [{ sourceId: 's1', excerpt: sources[0]!.description }],
  passageAssessments: [{ sourceId: 's1', passageIndex: 0, assessment: 'SUPPORTS' }],
};

function fixture(response: unknown, results: WebSearchResult[] = sources.slice(0, 1)) {
  const jobRepository = {
    claimJob: vi.fn().mockResolvedValue({
      claimed: true,
      job: {
        id: 'supplement-id',
        officialUrl: 'https://example.com/',
        supplement: { parentJobId: 'original', parentSourceSnapshotHash: 'original-hash', question },
      },
    }),
    completeJob: vi.fn(async (input: { result: ProductResearchSupplementResult }) => input.result),
    saveSupplementSearches: vi.fn().mockResolvedValue(true),
    failJob: vi.fn(),
    retryJobLease: vi.fn(),
  };
  const search = vi.fn().mockResolvedValue({ ok: true, results });
  const complete = vi.fn().mockResolvedValue(JSON.stringify(response));
  const service = new ProductResearchService();
  const run = () =>
    service.executeResearch('supplement-id', {
      jobRepository,
      searchClient: { search },
      llm: { complete, getModel: async () => 'fixture-model' },
    } as never);
  return { search, complete, jobRepository, run };
}

it('runs at most two question searches and settles a separately anchored answer', async () => {
  const { run, search, complete, jobRepository } = fixture(matched);
  expect(await run()).toMatchObject({
    answer: matched.answer,
    anchors: matched.anchors,
    unresolvedReason: null,
    sources: [{ id: 's1', url: sources[0]!.url }],
  });
  expect(search.mock.calls.map(call => call[0])).toEqual([`site:example.com ${question}`, `example.com ${question}`]);
  expect(search.mock.calls.map(call => call[1])).toEqual([3, 2]);
  expect(complete).toHaveBeenCalledOnce();
  expect(complete.mock.calls[0]?.[1]).toContain(question);
  expect(complete.mock.calls[0]?.[2]).toMatchObject({ supplement: true });
  expect(jobRepository.completeJob).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ jobId: 'supplement-id' })
  );
});

it('www가 붙은 주소의 보충 질문도 www 없는 호스트에서 찾는다', async () => {
  const { run, search, jobRepository } = fixture(matched);
  const { claimed, job } = await jobRepository.claimJob();
  jobRepository.claimJob.mockResolvedValue({ claimed, job: { ...job, officialUrl: 'https://www.example.com/' } });

  await run();

  expect(search.mock.calls.map(call => call[0])).toEqual([`site:example.com ${question}`, `example.com ${question}`]);
});

it.each([
  [
    'https://play.google.com/store/apps/details?id=viva.republica.toss',
    'site:play.google.com viva.republica.toss',
    'play.google.com viva.republica.toss',
  ],
  ['https://apps.apple.com/kr/app/toss/id839333328', 'site:apps.apple.com id839333328', 'apps.apple.com id839333328'],
])('스토어 주소로 시작한 조사의 보충 질문은 그 앱에서 찾는다 (%s)', async (officialUrl, scoped, host) => {
  const { run, search, jobRepository } = fixture(matched);
  const { claimed, job } = await jobRepository.claimJob();
  jobRepository.claimJob.mockResolvedValue({ claimed, job: { ...job, officialUrl } });

  await run();

  expect(search.mock.calls.map(call => call[0])).toEqual([`${scoped} ${question}`, `${host} ${question}`]);
});

it('긴 보충 질문을 나눠 찾을 때도 두 검색을 모두 그 앱으로 좁힌다', async () => {
  const { run, search, jobRepository } = fixture(matched);
  const { claimed, job } = await jobRepository.claimJob();
  const longQuestion = Array.from({ length: 100 }, (_, index) => `질문${index + 100}`)
    .join('')
    .slice(0, 500);
  jobRepository.claimJob.mockResolvedValue({
    claimed,
    job: {
      ...job,
      officialUrl: 'https://apps.apple.com/kr/app/toss/id839333328',
      supplement: { ...job.supplement, question: longQuestion },
    },
  });

  expect(await run()).toMatchObject({ unresolvedReason: null });

  const [first, second] = search.mock.calls.map(call => String(call[0]));
  const head = first!.slice('site:apps.apple.com id839333328 '.length);
  const tail = second!.slice('id839333328 '.length);
  expect([first!.length, second!.length]).toEqual([400, 400]);
  expect(first).toBe(`site:apps.apple.com id839333328 ${longQuestion.slice(0, head.length)}`);
  expect(second).toBe(`id839333328 ${longQuestion.slice(-tail.length)}`);
});

it('저장된 검색 결과를 이어서 쓸 때 강조 태그를 지운 발췌로 답한다', async () => {
  const { run, search, complete, jobRepository } = fixture(matched);
  const saved = {
    ...sources[0]!,
    title: '<strong>모바일</strong> 지원 안내',
    description: '이 기능은 <strong>iOS</strong> 앱에서도 사용할 수 있습니다.',
    extraSnippets: [],
  };
  const { claimed, job } = await jobRepository.claimJob();
  jobRepository.claimJob.mockResolvedValue({
    claimed,
    job: { ...job, supplement: { ...job.supplement, searches: [[saved], []] } },
  });

  expect(await run()).toMatchObject({
    answer: matched.answer,
    sources: [{ title: '모바일 지원 안내', snippet: sources[0]!.description }],
  });
  expect(search).not.toHaveBeenCalled();
  expect(complete.mock.calls[0]?.[1]).not.toContain('<strong>');
});

it('records missing sources without asking the model to answer', async () => {
  const { run, complete } = fixture(matched, []);
  expect(await run()).toMatchObject({ answer: null, anchors: [], sources: [], unresolvedReason: expect.any(String) });
  expect(complete).not.toHaveBeenCalled();
});

it.each([
  {
    ...matched,
    anchors: [{ sourceId: 's1', excerpt: '인용문이 출처에 없습니다.' }],
    passageAssessments: [
      ...matched.passageAssessments,
      { sourceId: 's2', passageIndex: 0, assessment: 'INSUFFICIENT' },
    ],
  },
  {
    ...matched,
    passageAssessments: [...matched.passageAssessments, { sourceId: 's2', passageIndex: 0, assessment: 'CONFLICTS' }],
  },
  matched,
  {
    ...matched,
    anchors: [{ sourceId: 's2', excerpt: sources[1]!.description }],
    passageAssessments: [
      { sourceId: 's1', passageIndex: 0, assessment: 'INSUFFICIENT' },
      { sourceId: 's2', passageIndex: 0, assessment: 'SUPPORTS' },
    ],
  },
])('keeps unsupported or disputed answers unresolved', async response => {
  const { run } = fixture(response, sources);
  expect(await run()).toMatchObject({ answer: null, anchors: [], unresolvedReason: expect.any(String) });
});

it('requires separate assessments of every retained passage from the same source', async () => {
  const hit = { ...sources[0]!, extraSnippets: [sources[1]!.description] };
  const conflictingPassage = { sourceId: 's1', passageIndex: 1, assessment: 'CONFLICTS' };
  const classified = fixture({ ...matched, passageAssessments: [...matched.passageAssessments, conflictingPassage] }, [
    hit,
  ]);
  expect(await classified.run()).toMatchObject({ answer: null, unresolvedReason: '검색 출처의 설명이 서로 다릅니다.' });
  expect(await fixture(matched, [hit]).run()).toMatchObject({
    answer: null,
    unresolvedReason: '모든 검색 발췌를 검토한 답변을 확인할 수 없습니다.',
  });
});

it('retries a failed result write without copying private database parameters into the job error', async () => {
  const { run, jobRepository } = fixture(matched);
  jobRepository.completeJob.mockRejectedValueOnce(new Error('Failed query: params: synthetic-private-excerpt'));
  await run();
  expect(jobRepository.retryJobLease).toHaveBeenCalledExactlyOnceWith({
    jobId: 'supplement-id',
    leaseToken: expect.any(String),
    errorCode: 'RETRY_EXHAUSTED',
    errorMessage: '리서치 실행 중 오류가 발생했습니다.',
  });
});

it('rejects an exact substring that removes the platform qualifier', async () => {
  const excerpt = 'iOS에서 지원합니다.';
  const { run } = fixture({ ...matched, answer: excerpt, anchors: [{ sourceId: 's1', excerpt }] }, [
    {
      ...sources[0]!,
      description: `Android에서는 지원하지 않으며 iOS에서 지원합니다.`,
    },
  ]);
  expect(await run()).toMatchObject({ answer: null, anchors: [], unresolvedReason: expect.any(String) });
});

it('keeps an answer unresolved if its source passages cannot fit together in description evidence', async () => {
  const first = '가'.repeat(290);
  const second = 'iOS 17 이상에서만 사용할 수 있습니다.';
  const { run } = fixture(
    {
      ...matched,
      answer: `${first}\n${second}`,
      anchors: [
        { sourceId: 's1', excerpt: first },
        { sourceId: 's1', excerpt: second },
      ],
      passageAssessments: [...matched.passageAssessments, { sourceId: 's1', passageIndex: 1, assessment: 'SUPPORTS' }],
    },
    [{ ...sources[0]!, description: first, extraSnippets: [second] }]
  );
  expect(await run()).toMatchObject({ answer: null, anchors: [], unresolvedReason: expect.any(String) });
});

const assessAll = (count: number, conflictAt?: number) =>
  Array.from({ length: count }, (_, passageIndex) => {
    if (passageIndex === conflictAt) return { sourceId: 's1', passageIndex, assessment: 'CONFLICTS' };
    return { sourceId: 's1', passageIndex, assessment: passageIndex === 0 ? 'SUPPORTS' : 'INSUFFICIENT' };
  });
const settings = ['배경 설정', '화면 설정', '계정 설정', '알림 설정', '언어 설정'];

it('도움말 하나에서 추가 발췌 다섯 개가 나와도 모두 검토해 답한다', async () => {
  const { run, complete } = fixture({ ...matched, passageAssessments: assessAll(6) }, [
    { ...sources[0]!, extraSnippets: settings },
  ]);
  expect(await run()).toMatchObject({
    answer: matched.answer,
    unresolvedReason: null,
    sources: [{ extraSnippets: settings }],
  });
  expect(JSON.parse(complete.mock.calls[0]![1].split('\n반드시')[0]).sources[0].extraSnippets).toEqual(settings);
  const { passageAssessments } = ProductResearchService.supplementResponseFormat().json_schema.schema.properties;
  expect(passageAssessments.maxItems).toBeGreaterThanOrEqual(6);
  expect(passageAssessments.items.properties.passageIndex.maximum).toBeGreaterThanOrEqual(5);
});

it('두 검색이 같은 페이지의 다른 발췌를 찾아도 답한다', async () => {
  const later = settings.map(passage => `${passage} 바꾸기`);
  const { run, search } = fixture({ ...matched, passageAssessments: assessAll(12) });
  search
    .mockResolvedValueOnce({ ok: true, results: [{ ...sources[0]!, extraSnippets: settings }] })
    .mockResolvedValueOnce({
      ok: true,
      results: [{ ...sources[0]!, description: '설정 안내', extraSnippets: later }],
    });
  expect(await run()).toMatchObject({
    answer: matched.answer,
    unresolvedReason: null,
    sources: [{ extraSnippets: ['설정 안내', ...settings, ...later] }],
  });
});

it('같은 페이지의 결과 다섯 건에서 나온 발췌를 모두 검토해 답한다', async () => {
  const hits = Array.from({ length: 5 }, (_, hit) => ({
    ...sources[0]!,
    url: `${sources[0]!.url}#${hit}`,
    description: hit === 0 ? sources[0]!.description : `안내 ${hit}`,
    extraSnippets: settings.map(passage => `${passage} ${hit}`),
  }));
  const { run, search } = fixture({ ...matched, passageAssessments: assessAll(30) });
  search
    .mockResolvedValueOnce({ ok: true, results: hits.slice(0, 3) })
    .mockResolvedValueOnce({ ok: true, results: hits.slice(3) });
  expect(await run()).toMatchObject({ answer: matched.answer, unresolvedReason: null });
});

it('keeps a conflicting top-ranked passage when both searches found the same source', async () => {
  const conflict = '이 기능은 Android에서만 지원합니다.';
  const initial = sources[0]!;
  const { run, search } = fixture({ ...matched, passageAssessments: assessAll(8, 1) });
  search
    .mockResolvedValueOnce({
      ok: true,
      results: [
        { ...initial, url: initial.url + '#ios', extraSnippets: ['첫 발췌', '두 번째 발췌', '세 번째 발췌'] },
        {
          ...initial,
          url: initial.url + '#settings',
          description: '설정 안내',
          extraSnippets: ['배경 설정', '계정 설정'],
        },
      ],
    })
    .mockResolvedValueOnce({
      ok: true,
      results: [{ ...initial, url: initial.url + '#support', description: conflict }],
    });
  expect(await run()).toMatchObject({
    answer: null,
    unresolvedReason: '검색 출처의 설명이 서로 다릅니다.',
    sources: [
      {
        extraSnippets: [conflict, '설정 안내', '첫 발췌', '두 번째 발췌', '세 번째 발췌', '배경 설정', '계정 설정'],
      },
    ],
  });
});

it('마지막 추가 발췌가 답과 충돌하면 미확인으로 남긴다', async () => {
  const { run } = fixture({ ...matched, passageAssessments: assessAll(6, 5) }, [
    { ...sources[0]!, extraSnippets: [...settings.slice(0, 4), '이 기능은 Android에서만 지원합니다.'] },
  ]);
  expect(await run()).toMatchObject({
    answer: null,
    anchors: [],
    unresolvedReason: '검색 출처의 설명이 서로 다릅니다.',
  });
});

it('모델이 추가 발췌 하나를 검토하지 않으면 미확인으로 남긴다', async () => {
  const { run } = fixture({ ...matched, passageAssessments: assessAll(5) }, [
    { ...sources[0]!, extraSnippets: settings },
  ]);
  expect(await run()).toMatchObject({
    answer: null,
    unresolvedReason: '모든 검색 발췌를 검토한 답변을 확인할 수 없습니다.',
  });
});

it.each([
  { ...sources[0]!, extraSnippets: Array.from({ length: 30 }, (_, index) => `설정 ${index}`) },
  { ...sources[0]!, extraSnippets: settings, passagesTruncated: true as const },
  { ...sources[0]!, description: `${'가'.repeat(700)} 이 기능은 Android에서만 지원합니다.` },
])('does not answer after clipping provider passages from a single search hit', async source => {
  const { run, complete } = fixture(matched, [source]);
  expect(await run()).toMatchObject({
    answer: null,
    unresolvedReason: '같은 출처에서 찾은 발췌를 모두 검토할 수 없습니다.',
  });
  expect(complete).not.toHaveBeenCalled();
});

it.each([
  ['JSON이 아닌 답', '이 기능은 iOS 앱에서도'],
  ['중간에 끊긴 답', JSON.stringify(matched).slice(0, 40)],
  ['코드 블록으로 감싼 답', `\`\`\`json\n${JSON.stringify(matched)}\n\`\`\``],
  ['답과 이유가 모두 없는 답', JSON.stringify({ ...matched, answer: null, anchors: [] })],
  ['답과 이유가 모두 빈 답', JSON.stringify({ ...matched, answer: ' ', unresolvedReason: '' })],
  ['필드가 없는 답', '{}'],
])('읽지 못한 답은 결론으로 저장하지 않고 다시 묻는다 (%s)', async (_, broken) => {
  const { run, complete, jobRepository } = fixture(matched);
  complete.mockResolvedValueOnce(broken);
  await run();
  expect(jobRepository.completeJob).not.toHaveBeenCalled();
  expect(jobRepository.failJob).not.toHaveBeenCalled();
  expect(jobRepository.retryJobLease).toHaveBeenCalledExactlyOnceWith({
    jobId: 'supplement-id',
    leaseToken: expect.any(String),
    errorCode: 'INVALID_GENERATION',
    errorMessage: 'AI의 답을 읽지 못했습니다. 질문을 다시 요청해 주세요.',
  });
});

it('첫 답이 깨져도 저장한 검색 결과로 다시 물어 정상 답을 남긴다', async () => {
  const { run, search, complete, jobRepository } = fixture(matched);
  complete.mockResolvedValueOnce('{"answer":');
  await run();
  const searchCount = search.mock.calls.length;
  const { claimed, job } = await jobRepository.claimJob();
  const { searches } = jobRepository.saveSupplementSearches.mock.lastCall![0];
  jobRepository.claimJob.mockResolvedValue({ claimed, job: { ...job, supplement: { ...job.supplement, searches } } });

  expect(await run()).toMatchObject({ answer: matched.answer, unresolvedReason: null });
  expect(search).toHaveBeenCalledTimes(searchCount);
  expect(complete).toHaveBeenCalledTimes(2);
});

it('이유와 함께 답할 수 없다고 하면 미확인과 그 이유를 남긴다', async () => {
  const unresolvedReason = '두 발췌의 지원 버전이 서로 다릅니다.';
  const { run, jobRepository } = fixture({ ...matched, answer: null, anchors: [], unresolvedReason });
  expect(await run()).toMatchObject({ answer: null, anchors: [], unresolvedReason });
  expect(jobRepository.retryJobLease).not.toHaveBeenCalled();
});
