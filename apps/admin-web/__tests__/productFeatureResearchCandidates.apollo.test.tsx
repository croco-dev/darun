// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ProductFeatureResearchPanel } from '../features/products/ProductDetailFeatureSection/ProductFeatureResearchPanel';

vi.mock('@darun/ui-admin', () => ({
  AdminPanel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  AdminSectionBody: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  AdminSectionHeader: ({ title }: { title: string }) => <h2>{title}</h2>,
}));
vi.mock('../features/llm-jobs/useRefreshTranslationFreshness', () => ({
  useRefreshTranslationFreshness: () => () => undefined,
}));

const features = [
  { id: 'collaboration', name: '공동 편집', summary: '여러 사용자 동시 문서 편집' },
  { id: 'sync', name: '문서 동기화', summary: '동시 문서 편집 내용 동기화' },
  { id: 'media', name: '실시간 협업 편집', summary: '오디오 파일 편집을 제공합니다.' },
  { id: 'backup', name: '백업', summary: null },
];
const proposals = [
  { name: '실시간 협업 편집', summary: '여러 사용자 동시 문서 편집을 제공합니다.' },
  { name: '문서 공동 작성', summary: '사용자 동시 문서 편집' },
  { name: '사용량 내보내기', summary: '월별 통계 다운로드' },
];

let client: ApolloClient;
afterEach(() => {
  cleanup();
  client.stop();
});

async function mount(existing = features, suggestions = proposals) {
  const apply = vi.fn();
  client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'AdminProductFeatureResearchWorkspace') {
            observer.next({
              data: {
                adminProductFeatureResearch: {
                  productId: 'product',
                  revision: 'rev-1',
                  canApply: true,
                  features: existing,
                  job: {
                    id: 'job-1',
                    status: 'completed',
                    officialUrl: 'https://example.com',
                    result: {
                      promptVersion: 'research-v6',
                      features: suggestions.map(proposal => ({
                        ...proposal,
                        evidenceType: null,
                        anchors: [],
                        availability: null,
                      })),
                      heldFeatures: [],
                      sources: [],
                    },
                  },
                  latestApplied: null,
                },
              },
            });
          } else if (operation.operationName === 'ApplyAdminProductFeatureResearch') {
            apply(operation.variables);
            observer.next({ data: { applyProductFeatureResearch: { jobId: 'job-1', changes: [] } } });
          } else {
            observer.error(new Error('Unexpected operation: ' + operation.operationName));
          }
          observer.complete();
        })
    ),
  });
  render(
    <ApolloProvider client={client}>
      <ProductFeatureResearchPanel slug="example" />
    </ApolloProvider>
  );
  const form = await screen.findByRole('form', { name: '기능 제안 비교' });
  const proposal = (index: number) => within(form).getByRole('group', { name: suggestions[index]!.name });
  return { form, proposal, apply };
}

it('표현이 다른 후보의 이름과 요약을 보여주고, 요약이 다른 동명 기능은 추천하지 않는다', async () => {
  const { form, proposal, apply } = await mount();
  const candidates = within(proposal(0)).getByRole('list', { name: '비교할 기존 기능 후보' });

  expect(within(candidates).getAllByRole('listitem')).toHaveLength(2);
  const collaboration = within(within(candidates).getByText('공동 편집').closest('li')!);
  expect(collaboration.getByText('여러 사용자 동시 문서 편집')).toBeTruthy();
  expect(collaboration.getByText('이름에 공통으로 쓰인 말 · 편집')).toBeTruthy();
  expect(collaboration.getByText(/요약에 공통으로 쓰인 말.*동시/)).toBeTruthy();
  expect(within(candidates).queryByText('실시간 협업 편집')).toBeNull();
  expect(within(proposal(2)).queryByRole('list', { name: '비교할 기존 기능 후보' })).toBeNull();

  expect(within(proposal(0)).getByRole<HTMLSelectElement>('combobox').value).toBe('');
  expect(within(form).getByRole<HTMLButtonElement>('button', { name: '선택한 기능 0개 반영' }).disabled).toBe(true);
  expect(apply).not.toHaveBeenCalled();
});

it('요약 문장에서 조사가 달라도 공통 단어를 찾아 기존 기능을 추천한다', async () => {
  const oldSummary = '한 문서를 여러 사용자가 동시에 수정합니다.';
  const newSummary = '같은 문서에서 팀원들과 실시간으로 함께 편집할 수 있습니다.';
  const { proposal } = await mount(
    [{ ...features[0]!, summary: oldSummary }],
    [{ ...proposals[0]!, summary: newSummary }]
  );
  const candidates = within(proposal(0)).getByRole('list', { name: '비교할 기존 기능 후보' });

  expect(within(candidates).getByText(oldSummary)).toBeTruthy();
  expect(within(candidates).getByText('요약에 공통으로 쓰인 말 · 문서')).toBeTruthy();
});

it.each([null, '여러 팀원이 함께 원고를 편집합니다.'])(
  '기존 요약이 %s일 때도 공통 역할이 드러나는 이름을 비교한다',
  async summary => {
    const { proposal } = await mount(
      [
        { id: 'collaboration', name: '공동 편집 기능', summary },
        { id: 'stats', name: '실시간 통계', summary: null },
      ],
      [{ name: '실시간 협업 편집', summary: '여러 사람이 동시에 같은 문서를 편집합니다.' }]
    );
    const candidates = within(proposal(0)).getByRole('list', { name: '비교할 기존 기능 후보' });

    expect(within(candidates).getByText('이름에 공통으로 쓰인 말 · 편집')).toBeTruthy();
    expect(within(candidates).getByRole('button', { name: '공동 편집 기능 수정 대상으로 선택' })).toBeTruthy();
    expect(within(candidates).queryByText('실시간 통계')).toBeNull();
  }
);

it.each([
  { existing: { name: 'C++', summary: null }, suggestion: { name: 'C#', summary: '언어 도구' } },
  {
    existing: { name: 'C++ SDK', summary: 'C++ SDK를 지원합니다.' },
    suggestion: { name: 'C# SDK', summary: 'C# SDK를 지원합니다.' },
  },
])('이름과 요약의 기호를 보존해 서로 다른 기술을 구분한다', async ({ existing, suggestion }) => {
  const { proposal } = await mount([{ id: 'cpp', ...existing }], [suggestion]);

  expect(within(proposal(0)).queryByRole('list', { name: '비교할 기존 기능 후보' })).toBeNull();
});

it('이름에 설명의 단어가 모두 들어 있어도 같은 요약을 가진 기능을 추천한다', async () => {
  const summary = '문서 편집을 지원합니다.';
  const { proposal } = await mount(
    [{ id: 'document-edit', name: '문서 편집', summary }],
    [{ name: '문서 편집 도구', summary }]
  );

  expect(within(proposal(0)).getByRole('button', { name: '문서 편집 수정 대상으로 선택' })).toBeTruthy();
});

it('이름 표현과 요약의 어순이 달라도 같은 기존 기능을 비교할 수 있다', async () => {
  const { proposal } = await mount(
    [{ id: 'collaboration', name: '공동 편집', summary: '실시간 공동 편집을 지원합니다.' }],
    [{ name: '실시간 협업 편집', summary: '공동 편집을 실시간으로 지원합니다.' }]
  );
  const candidates = within(proposal(0)).getByRole('list', { name: '비교할 기존 기능 후보' });

  expect(within(candidates).getByRole('button', { name: '공동 편집 수정 대상으로 선택' })).toBeTruthy();
  expect(within(candidates).getByText('요약에 공통으로 쓰인 말 · 공동, 편집을, 실시간')).toBeTruthy();
});

it('공통 이름 단어 없이 짧은 요약만 일치해도 기존 기능을 추천한다', async () => {
  const summary = 'SSO를 지원합니다.';
  const { proposal } = await mount([{ id: 'sso', name: '싱글 사인온', summary }], [{ name: '통합 로그인', summary }]);

  expect(within(proposal(0)).getByRole('button', { name: '싱글 사인온 수정 대상으로 선택' })).toBeTruthy();
});

it.each(['워크플로 자동화', '워크플로를 자동화합니다.'])(
  '요약 %s에 있는 원래 명사를 공통어로 표시한다',
  async summary => {
    const { proposal } = await mount(
      [{ id: 'workflow', name: '업무 자동화', summary: '워크플로 자동화' }],
      [{ name: '작업 자동화', summary }]
    );
    const candidates = within(proposal(0)).getByRole('list', { name: '비교할 기존 기능 후보' });

    expect(within(candidates).getByText('요약에 공통으로 쓰인 말 · 워크플로, 자동화')).toBeTruthy();
  }
);

it.each([
  ['사용자는 오디오 파일을 편집할 수 있습니다.', '사용자는 여러 명과 문서를 함께 편집할 수 있습니다.'],
  ['오디오 음향을 실시간으로 편집할 수 있습니다.', '문서를 실시간으로 편집할 수 있습니다.'],
])('동명 기능의 다른 설명 %s을 제안 %s과 구분한다', async (existingSummary, proposalSummary) => {
  const name = '실시간 협업 편집';
  const { proposal } = await mount(
    [{ id: 'audio-edit', name, summary: existingSummary }],
    [{ name, summary: proposalSummary }]
  );
  const group = within(proposal(0));

  expect(group.queryByRole('list', { name: '비교할 기존 기능 후보' })).toBeNull();
  expect(group.getByRole('option', { name: '실시간 협업 편집 수정' })).toBeTruthy();
});

it('이름이 같은 후보도 선택 버튼에서 각자의 요약으로 구분할 수 있다', async () => {
  const name = '리포트 내보내기';
  const csvSummary = '고객별 월간 지표 CSV 다운로드';
  const pdfSummary = '고객별 월간 지표 PDF 다운로드';
  const { proposal } = await mount(
    [
      { id: 'csv', name, summary: csvSummary },
      { id: 'pdf', name, summary: pdfSummary },
    ],
    [{ name, summary: '고객별 월간 지표 CSV PDF' }]
  );
  const group = within(proposal(0));
  const options = { name: '리포트 내보내기 수정 대상으로 선택' };

  expect(group.getByRole('button', { ...options, description: csvSummary })).toBeTruthy();
  fireEvent.click(group.getByRole('button', { ...options, description: pdfSummary }));

  expect(group.getByRole<HTMLSelectElement>('combobox').value).toBe('pdf');
});

it('후보를 골라도 저장은 반영 버튼에서만 일어나며 수정 ID, 중복 방지, 새 기능 선택을 유지한다', async () => {
  const { form, proposal, apply } = await mount();
  const first = within(proposal(0));
  const second = within(proposal(1));
  const selectCollaboration = (scope: typeof first) =>
    fireEvent.click(scope.getByRole('button', { name: '공동 편집 수정 대상으로 선택' }));

  selectCollaboration(first);
  expect(first.getByRole<HTMLSelectElement>('combobox').value).toBe('collaboration');
  expect(first.getByText('공동 편집 · 여러 사용자 동시 문서 편집')).toBeTruthy();
  selectCollaboration(second);
  expect(within(form).getByRole('alert').textContent).toContain('기존 기능 하나에는 제안 하나만 반영');
  expect(within(form).getByRole<HTMLButtonElement>('button', { name: '선택한 기능 2개 반영' }).disabled).toBe(true);
  expect(apply).not.toHaveBeenCalled();

  fireEvent.change(second.getByRole('combobox'), { target: { value: '' } });
  fireEvent.change(within(proposal(2)).getByRole('combobox'), { target: { value: 'add' } });
  fireEvent.click(within(form).getByRole('button', { name: '선택한 기능 2개 반영' }));

  await screen.findByText('선택한 기능과 근거를 반영했습니다.');
  expect(apply).toHaveBeenCalledExactlyOnceWith({
    input: {
      productId: 'product',
      jobId: 'job-1',
      expectedRevision: 'rev-1',
      selections: [
        { proposal: 0, featureId: 'collaboration' },
        { proposal: 2, featureId: null },
      ],
    },
  });
});
