// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductFeatureResearchPanel } from '../features/products/ProductDetailFeatureSection/ProductFeatureResearchPanel';

vi.mock('@darun/ui-admin', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/ui-admin')>()),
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

type AnchorFixture = { sourceId: string; excerpt: string; productScope?: string };
type SuggestionFixture = (typeof proposals)[number] & {
  anchors?: AnchorFixture[];
  scopeAnchors?: AnchorFixture[] | null;
};
type EvidenceFixture = { anchors: AnchorFixture[]; sources: ReturnType<typeof source>[] };

async function mount(
  existing = features,
  suggestions: SuggestionFixture[] = proposals,
  research: {
    sources: ReturnType<typeof source>[];
    adopted: (featureId: string) => EvidenceFixture | null;
    latestApplied?: EvidenceFixture & { jobId: string };
    start?: () => Error | string;
    promptVersion?: string;
    warnings?: string[];
  } = { sources: [], adopted: () => null }
) {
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
                    id: operation.variables['jobId'] ?? 'job-1',
                    status: 'completed',
                    officialUrl: 'https://example.com',
                    result: {
                      promptVersion: research.promptVersion ?? 'research-v6',
                      warnings: research.warnings ?? [],
                      features: suggestions.map(proposal => ({
                        ...proposal,
                        evidenceType: null,
                        anchors: proposal.anchors ?? [],
                        scopeAnchors: proposal.scopeAnchors === undefined ? [] : proposal.scopeAnchors,
                        availability: null,
                      })),
                      heldFeatures: [],
                      sources: research.sources,
                    },
                  },
                  latestApplied: research.latestApplied
                    ? {
                        jobId: research.latestApplied.jobId,
                        changes: [
                          {
                            featureId: 'collaboration',
                            before: null,
                            after: features[0],
                            anchors: research.latestApplied.anchors,
                          },
                        ],
                        sources: research.latestApplied.sources,
                      }
                    : null,
                },
              },
            });
          } else if (operation.operationName === 'AdminProductFeatureAdoptedEvidence') {
            observer.next({
              data: { adminProductFeatureAdoptedEvidence: research.adopted(operation.variables['featureId']) },
            });
          } else if (operation.operationName === 'ApplyAdminProductFeatureResearch') {
            apply(operation.variables);
            observer.next({ data: { applyProductFeatureResearch: { jobId: 'job-1', changes: [] } } });
          } else if (operation.operationName === 'RequestAdminProductFeatureResearch' && research.start) {
            const started = research.start();
            if (started instanceof Error) {
              observer.error(started);
              return;
            }
            observer.next({ data: { requestProductFeatureResearch: { id: started } } });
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

it('요약에 공통어가 없어도 이름의 역할을 나타내는 단어가 여러 개 겹치면 후보로 보여준다', async () => {
  const { proposal } = await mount(
    [{ id: 'collaboration', name: '공동 문서 편집', summary: '한 원고를 팀원들과 동시에 수정할 수 있습니다.' }],
    [{ name: '실시간 협업 문서 편집', summary: '여러 사람이 함께 같은 문서에 변경 사항을 입력합니다.' }]
  );
  const candidates = within(proposal(0)).getByRole('list', { name: '비교할 기존 기능 후보' });

  expect(within(candidates).getByText('이름에 공통으로 쓰인 말 · 문서, 편집')).toBeTruthy();
});

it.each([
  { existing: { name: 'C++', summary: null }, suggestion: { name: 'C#', summary: '언어 도구' } },
  {
    existing: { name: 'C++ SDK', summary: 'C++ SDK를 지원합니다.' },
    suggestion: { name: 'C# SDK', summary: 'C# SDK를 지원합니다.' },
  },
  {
    existing: { name: 'C SDK', summary: 'C SDK를 지원합니다.' },
    suggestion: { name: 'R SDK', summary: 'R SDK를 지원합니다.' },
  },
  {
    existing: { name: 'C SDK', summary: 'SDK를 지원합니다.' },
    suggestion: { name: 'R SDK', summary: 'SDK를 지원합니다.' },
  },
])('이름과 요약의 표기를 보존해 서로 다른 기술을 구분한다', async ({ existing, suggestion }) => {
  const { proposal } = await mount([{ id: 'cpp', ...existing }], [suggestion]);

  expect(within(proposal(0)).queryByRole('list', { name: '비교할 기존 기능 후보' })).toBeNull();
});

it.each(['문서 편집을 지원합니다.', '문서 편집을 제공합니다.', '문서를 편집합니다.'])(
  '이름에 설명의 단어가 모두 들어 있어도 요약이 %s인 기능을 추천한다',
  async summary => {
    const { proposal } = await mount(
      [{ id: 'document-edit', name: '문서 편집 기능', summary }],
      [{ name: '문서 편집 도구', summary: '문서 편집을 지원합니다.' }]
    );

    expect(within(proposal(0)).getByRole('button', { name: '문서 편집 기능 수정 대상으로 선택' })).toBeTruthy();
  }
);

it('이름에 일반적인 수식어가 붙어도 요약이 구체적으로 겹치는 기능을 추천한다', async () => {
  const { proposal } = await mount(
    [
      {
        id: 'document-edit',
        name: '실시간 문서 편집',
        summary: '여러 사람이 같은 문서를 동시에 편집합니다.',
      },
      {
        id: 'edit-settings',
        name: '실시간 문서 편집 기능',
        summary: '관리자가 편집 이력의 보존 기간과 권한을 구성합니다.',
      },
    ],
    [{ name: '실시간 문서 편집 도구', summary: '팀원이 같은 문서를 동시에 편집할 수 있습니다.' }]
  );
  const candidates = within(proposal(0)).getByRole('list', { name: '비교할 기존 기능 후보' });

  expect(within(candidates).getAllByRole('listitem')).toHaveLength(1);
  expect(within(candidates).getByRole('button', { name: '실시간 문서 편집 수정 대상으로 선택' })).toBeTruthy();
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

it.each([
  ['문서 공동 편집', '여러 팀원이 원고를 동시에 수정합니다.'],
  ['문서 공동 편집', '원고 수정은 여러 팀원이 동시에 할 수 있습니다.'],
  ['공동 문서 편집', '여러 팀원이 원고를 동시에 수정합니다.'],
])('이름 %s과 요약 %s의 단어 순서가 달라도 같은 기능을 비교할 수 있다', async (name, summary) => {
  const { proposal } = await mount(
    [{ id: 'document-edit', name: '공동 문서 편집', summary: '여러 팀원이 동시에 원고를 수정합니다.' }],
    [{ name, summary }]
  );

  expect(within(proposal(0)).getByRole('button', { name: '공동 문서 편집 수정 대상으로 선택' })).toBeTruthy();
});

it('구체적인 요약이 일치하는 기존 기능을 이름과 요약 일부가 겹치는 후보보다 먼저 보여준다', async () => {
  const summary = '팀원과 원고를 실시간으로 공동 수정합니다.';
  const { proposal } = await mount(
    [
      ...(
        [
          ['이미지', '이미지를'],
          ['영상', '영상을'],
          ['오디오', '오디오를'],
        ] as const
      ).map(([subject, object]) => ({
        id: subject,
        name: `${subject} 편집`,
        summary: `팀원과 ${object} 실시간으로 공동 수정합니다.`,
      })),
      { id: 'document-collaboration', name: '원고 협업', summary },
    ],
    [{ name: '문서 편집', summary }]
  );
  const candidates = within(proposal(0)).getByRole('list', { name: '비교할 기존 기능 후보' });
  const rows = within(candidates).getAllByRole('listitem');

  expect(rows).toHaveLength(3);
  expect(within(rows[0]!).getByRole('button', { name: '원고 협업 수정 대상으로 선택' })).toBeTruthy();
});

it('공통 이름 단어 없이 짧은 요약만 일치해도 기존 기능을 추천한다', async () => {
  const summary = 'SSO를 지원합니다.';
  const { proposal } = await mount([{ id: 'sso', name: '싱글 사인온', summary }], [{ name: '통합 로그인', summary }]);

  expect(within(proposal(0)).getByRole('button', { name: '싱글 사인온 수정 대상으로 선택' })).toBeTruthy();
});

it('같은 이름에서 한 개뿐인 요약 핵심어가 일치하면 어미가 달라도 비교한다', async () => {
  const name = '통합 로그인';
  const { proposal } = await mount(
    [{ id: 'sso', name, summary: 'SSO 지원' }],
    [{ name, summary: 'SSO를 지원합니다.' }]
  );

  expect(within(proposal(0)).getByRole('button', { name: '통합 로그인 수정 대상으로 선택' })).toBeTruthy();
});

it('구체적인 요약이 같은 기존 기능이 여럿이면 각각 비교할 수 있다', async () => {
  const summary = '회사 계정으로 한 번만 로그인합니다.';
  const { proposal } = await mount(
    [
      { id: 'sso', name: '싱글 사인온', summary },
      { id: 'saml', name: 'SAML 인증', summary },
    ],
    [{ name: '통합 로그인', summary }]
  );
  const group = within(proposal(0));

  expect(group.getByRole('button', { name: '싱글 사인온 수정 대상으로 선택' })).toBeTruthy();
  expect(group.getByRole('button', { name: 'SAML 인증 수정 대상으로 선택' })).toBeTruthy();
  expect(group.getByRole<HTMLSelectElement>('combobox').value).toBe('');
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
  [
    '실시간 협업 편집',
    '사용자는 오디오 파일을 편집할 수 있습니다.',
    '사용자는 여러 명과 문서를 함께 편집할 수 있습니다.',
  ],
  ['실시간 협업 편집', '오디오 음향을 실시간으로 편집할 수 있습니다.', '문서를 실시간으로 편집할 수 있습니다.'],
  [
    '빠른 실행',
    '설정 메뉴에서 채팅방을 바로 열 수 있습니다.',
    '설정 메뉴에서 비용 보고서를 바로 내려받을 수 있습니다.',
  ],
  [
    '빠른 실행',
    '관리자 설정 화면에서 채팅방을 바로 열 수 있습니다.',
    '관리자 설정 화면에서 비용 보고서를 바로 내려받을 수 있습니다.',
  ],
  [
    '빠른 실행',
    '관리자 설정 화면에서는 채팅방을 바로 열 수 있습니다.',
    '관리자 설정 화면에서는 비용 보고서를 바로 내려받을 수 있습니다.',
  ],
  ['빠른 실행', '채팅방을 클릭 두 번으로 열 수 있습니다.', '비용 보고서를 클릭 두 번으로 내려받을 수 있습니다.'],
  ['파일 변환', 'PNG를 PDF로 변환합니다.', 'PDF를 PNG로 변환합니다.'],
  ['파일 변환', 'PDF로 PNG를 변환합니다.', 'PDF를 PNG로 변환합니다.'],
  [
    '접근 제한',
    '외부 팀의 공유 문서 접근을 기본적으로 허용합니다.',
    '외부 팀의 공유 문서 접근을 기본적으로 허용하지 않습니다.',
  ],
])('동명 기능 %s의 기존 요약 %s과 새 요약 %s을 구분한다', async (name, existingSummary, proposalSummary) => {
  const { proposal } = await mount(
    [{ id: 'audio-edit', name, summary: existingSummary }],
    [{ name, summary: proposalSummary }]
  );
  const group = within(proposal(0));

  expect(group.queryByRole('list', { name: '비교할 기존 기능 후보' })).toBeNull();
  expect(group.getByRole('option', { name: `${name} 수정` })).toBeTruthy();
});

it.each([
  ['파일 변환.', '파일 변환'],
  ['파일 변환 기능', '파일 변환'],
  ['PNG PDF 변환', 'PDF PNG 변환'],
])('이름 %s과 %s의 요약에 있는 변환 방향을 구분한다', async (existingName, proposalName) => {
  const { proposal } = await mount(
    [{ id: 'png-to-pdf', name: existingName, summary: 'PNG를 PDF로 변환합니다.' }],
    [{ name: proposalName, summary: 'PDF를 PNG로 변환합니다.' }]
  );

  expect(within(proposal(0)).queryByRole('list', { name: '비교할 기존 기능 후보' })).toBeNull();
});

it('이름에 일반적인 수식어가 붙어도 정반대 동작의 기능은 추천하지 않는다', async () => {
  const { proposal } = await mount(
    [{ id: 'allow', name: '외부 접근 제한 도구', summary: '외부 팀의 공유 문서 접근을 기본적으로 허용합니다.' }],
    [{ name: '외부 접근 제한', summary: '외부 팀의 공유 문서 접근을 기본적으로 허용하지 않습니다.' }]
  );

  expect(within(proposal(0)).queryByRole('list', { name: '비교할 기존 기능 후보' })).toBeNull();
});

it.each([
  ['알림 전달', '알림 전달', '관리자가 팀원에게 알림을 보냅니다.', '팀원이 관리자에게 알림을 보냅니다.'],
  ['알림 전달', '알림 전달 기능', '관리자가 팀원에게 알림을 보냅니다.', '팀원이 관리자에게 알림을 보냅니다.'],
  ['사용자 차단', '사용자 차단', '관리자가 팀원을 차단합니다.', '팀원이 관리자를 차단합니다.'],
])(
  '이름 %s과 %s의 요약에서 주체와 대상이 바뀌면 서로 다른 기능으로 구분한다',
  async (name, newName, oldSummary, newSummary) => {
    const { proposal } = await mount(
      [{ id: 'reverse', name, summary: oldSummary }],
      [{ name: newName, summary: newSummary }]
    );

    expect(within(proposal(0)).queryByRole('list', { name: '비교할 기존 기능 후보' })).toBeNull();
  }
);

it('발신자와 수신자의 역할이 같으면 요약의 어순이 달라도 후보로 표시한다', async () => {
  const { proposal } = await mount(
    [{ id: 'notification', name: '알림 전달', summary: '관리자가 팀원에게 알림을 보냅니다.' }],
    [{ name: '알림 전달', summary: '팀원에게 관리자가 알림을 보냅니다.' }]
  );

  expect(within(proposal(0)).getByRole('button', { name: '알림 전달 수정 대상으로 선택' })).toBeTruthy();
});

it.each([
  ['PDF에서 PNG로 변환', 'PNG에서 PDF로 변환'],
  ['PNG 이미지 변환', 'PDF 형식 변환'],
])('제안 %s과 기존 기능 %s의 변환 방향을 요약에서 비교한다', async (name, reverseName) => {
  const { proposal } = await mount(
    [
      { id: 'forward', name: 'PDF의 PNG 내보내기', summary: 'PDF를 PNG로 변환합니다.' },
      { id: 'reverse', name: reverseName, summary: 'PNG를 PDF로 변환합니다.' },
    ],
    [{ name, summary: 'PDF를 PNG로 변환합니다.' }]
  );
  const candidates = within(proposal(0)).getByRole('list', { name: '비교할 기존 기능 후보' });

  expect(within(candidates).getByRole('button', { name: 'PDF의 PNG 내보내기 수정 대상으로 선택' })).toBeTruthy();
  expect(within(candidates).queryByText(reverseName)).toBeNull();
});

it.each([
  ['PDF 파일을 PNG로 변환합니다.', 'PNG 파일을 PDF로 변환합니다.'],
  ['PDF에서 PNG로 변환합니다.', 'PNG에서 PDF로 변환합니다.'],
  ['PDF를 PNG로 변환합니다.', '(PNG를 PDF로 변환합니다.)'],
  ['PNG로 PDF를 변환합니다.', 'PNG를 PDF로 변환합니다.'],
])('요약 %s과 %s의 변환 방향을 구분한다', async (summary, reverseSummary) => {
  const { proposal } = await mount(
    [
      { id: 'forward', name: 'PDF의 PNG 내보내기', summary },
      { id: 'reverse', name: 'PNG 문서의 PDF 변환', summary: reverseSummary },
    ],
    [{ name: 'PDF에서 PNG로 변환', summary }]
  );
  const candidates = within(proposal(0)).getByRole('list', { name: '비교할 기존 기능 후보' });

  expect(within(candidates).getByRole('button', { name: 'PDF의 PNG 내보내기 수정 대상으로 선택' })).toBeTruthy();
  expect(within(candidates).queryByText('PNG 문서의 PDF 변환')).toBeNull();
});

it.each([
  '설정 메뉴에서 사용할 수 있습니다.',
  '관리자 설정 화면에서 사용할 수 있습니다.',
  '작업 공간에서 바로 열 수 있습니다.',
])('기능을 설명하지 않는 공통 요약 %s이 이름이 비슷한 후보를 밀어내지 않는다', async summary => {
  const unrelated = ['알림 조정', '월별 통계', '보안 로그'].map(name => ({ id: name, name, summary }));
  const { proposal } = await mount(
    [...unrelated, { id: 'collaboration', name: '공동 편집', summary: null }],
    [{ name: '실시간 협업 편집', summary }]
  );
  const candidates = within(proposal(0)).getByRole('list', { name: '비교할 기존 기능 후보' });

  expect(within(candidates).getAllByRole('listitem')).toHaveLength(1);
  expect(within(candidates).getByRole('button', { name: '공동 편집 수정 대상으로 선택' })).toBeTruthy();
});

it('기능마다 표현만 다른 공통 안내도 후보 자리를 차지하지 않는다', async () => {
  const summary = '작업 공간에서 바로 열 수 있습니다.';
  const { proposal } = await mount(
    [
      { id: 'notifications', name: '실시간 알림', summary },
      { id: 'stats', name: '실시간 통계', summary: '작업 공간에서 열 수 있습니다.' },
      { id: 'logs', name: '실시간 보안', summary: '작업 공간에서 바로 이용할 수 있습니다.' },
      { id: 'collaboration', name: '공동 편집', summary: null },
    ],
    [{ name: '실시간 협업 편집', summary }]
  );
  const candidates = within(proposal(0)).getByRole('list', { name: '비교할 기존 기능 후보' });

  expect(within(candidates).getAllByRole('listitem')).toHaveLength(1);
  expect(within(candidates).getByRole('button', { name: '공동 편집 수정 대상으로 선택' })).toBeTruthy();
});

it.each(['PDF를 PNG로 변환합니다.', 'PDF를 PNG로 변환합니다'])(
  '동명 기능과 요약 %s이 일치하면 후보로 보여준다',
  async summary => {
    const name = '파일 변환';
    const { proposal } = await mount(
      [{ id: 'pdf-to-png', name, summary: 'PDF를 PNG로 변환합니다.' }],
      [{ name, summary }]
    );

    expect(within(proposal(0)).getByRole('button', { name: '파일 변환 수정 대상으로 선택' })).toBeTruthy();
  }
);

it('이름이 같은 후보도 선택 버튼에서 각자의 요약으로 구분할 수 있다', async () => {
  const name = '리포트 내보내기';
  const csvSummary = '고객별 월간 지표 CSV 다운로드';
  const pdfSummary = '고객별 월간 지표 PDF 다운로드';
  const { proposal } = await mount(
    [
      { id: 'csv', name, summary: csvSummary },
      { id: 'pdf', name, summary: pdfSummary },
    ],
    [{ name: '월간 리포트 내보내기', summary: '고객별 월간 지표 CSV PDF' }]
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

function source(id: string, path: string, title: string) {
  return { __typename: 'ResearchSourceGraph', id, url: `https://example.com/${path}`, title, hostname: 'example.com' };
}

it('compares excerpts by source URL after an explicit choice, and still offers a normal apply without history', async () => {
  const { form, proposal, apply } = await mount(
    features,
    [
      {
        ...proposals[0]!,
        anchors: [
          { sourceId: 's3', excerpt: 'Android에서도 사용할 수 있습니다.', productScope: 'UNCONFIRMED' },
          { sourceId: 's1', excerpt: '새 앱에서 문서를 함께 편집할 수 있습니다.' },
        ],
      },
    ],
    {
      sources: [source('s3', 'support', '지원 범위 안내'), source('s1', 'android', 'Android 앱 안내')],
      latestApplied: {
        jobId: 'previous-job',
        anchors: [{ sourceId: 's1', excerpt: 'iOS에서만 사용할 수 있습니다.' }],
        sources: [source('s1', 'support', '이전 조사에서 채택한 안내')],
      },
      adopted: featureId =>
        featureId === 'collaboration'
          ? {
              anchors: [
                { sourceId: 's1', excerpt: 'iOS에서만 사용할 수 있습니다.', productScope: 'UNCONFIRMED' },
                { sourceId: 's2', excerpt: '이전 앱 설치 안내입니다.' },
              ],
              sources: [source('s1', 'support', '기존 지원 범위 안내'), source('s2', 'legacy', '이전 앱 안내')],
            }
          : null,
    }
  );
  const select = within(proposal(0)).getByRole('combobox');
  expect(screen.queryByRole('region', { name: '채택 발췌와 이번 제안 비교' })).toBeNull();
  fireEvent.change(select, { target: { value: 'collaboration' } });
  const panel = within(await screen.findByRole('region', { name: '채택 발췌와 이번 제안 비교' }));
  const changed = within(panel.getByText('발췌 문구 변경').closest('li')!);
  expect(changed.getByText('iOS에서만 사용할 수 있습니다.')).toBeTruthy();
  expect(changed.getByText('Android에서도 사용할 수 있습니다.')).toBeTruthy();
  expect(changed.getAllByText('어느 제품인지 확인이 필요한 발췌')).toHaveLength(2);
  expect(changed.getByRole('link', { name: '기존 지원 범위 안내' }).getAttribute('href')).toBe(
    'https://example.com/support'
  );
  expect(changed.getByRole('link', { name: '지원 범위 안내' }).getAttribute('href')).toBe(
    'https://example.com/support'
  );
  expect(within(panel.getByText('새 근거').closest('li')!).getByRole('link', { name: 'Android 앱 안내' })).toBeTruthy();
  expect(
    within(panel.getByText('이번 검색에서 찾지 못한 근거').closest('li')!).getByRole('link', { name: '이전 앱 안내' })
  ).toBeTruthy();
  expect(apply).not.toHaveBeenCalled();

  fireEvent.change(select, { target: { value: 'backup' } });
  expect(screen.queryByRole('region', { name: '채택 발췌와 이번 제안 비교' })).toBeNull();
  expect(await screen.findByText('이 기능에 이전에 채택한 발췌가 없습니다.')).toBeTruthy();
  fireEvent.click(within(form).getByRole('button', { name: '선택한 기능 1개 반영' }));
  expect(apply).toHaveBeenCalledWith({
    input: {
      productId: 'product',
      jobId: 'job-1',
      expectedRevision: 'rev-1',
      selections: [{ proposal: 0, featureId: 'backup' }],
    },
  });
});

const paidPlan = { sourceId: 's1', excerpt: '사용량 내보내기는 Business 요금제에서만 제공합니다.' };

it('조건이 인용된 제안은 원문을 바로 보여 주고 확인한 뒤에만 반영한다', async () => {
  const { form, proposal, apply } = await mount(
    features,
    [
      { ...proposals[0]!, scopeAnchors: [{ sourceId: 's1', excerpt: '공동 편집은 웹에서만 됩니다.' }] },
      proposals[1]!,
      { ...proposals[2]!, scopeAnchors: [paidPlan] },
    ],
    { sources: [source('s1', 'pricing', '요금 안내')], adopted: () => null }
  );
  const paid = within(proposal(2));
  const conditions = within(paid.getByRole('list', { name: '원문에 나온 요금제·플랫폼 조건' }));
  expect(conditions.getByText(paidPlan.excerpt).closest('details')).toBeNull();
  expect(conditions.getByRole('link', { name: '요금 안내' }).getAttribute('href')).toBe('https://example.com/pricing');
  expect(within(proposal(1)).queryByText('원문에 나온 요금제·플랫폼 조건')).toBeNull();
  expect(within(form).queryByRole('checkbox')).toBeNull();

  const submit = () => within(form).getByRole<HTMLButtonElement>('button', { name: /^선택한 기능 \d개 반영$/ });
  fireEvent.change(within(proposal(1)).getByRole('combobox'), { target: { value: 'sync' } });
  expect(submit().disabled).toBe(false);

  fireEvent.change(paid.getByRole('combobox'), { target: { value: 'add' } });
  expect(submit().disabled).toBe(true);
  fireEvent.submit(form);
  expect(apply).not.toHaveBeenCalled();

  fireEvent.click(paid.getByRole('checkbox', { name: '사용량 내보내기의 요금제·플랫폼 조건을 확인했습니다' }));
  expect(submit().disabled).toBe(false);
  fireEvent.click(submit());
  await screen.findByText('선택한 기능과 근거를 반영했습니다.');
  expect(apply.mock.calls[0]![0].input.selections).toEqual([
    { proposal: 1, featureId: 'sync' },
    { proposal: 2, featureId: null },
  ]);
});

it('조건을 불러오지 못한 제안은 고르면 이유를 알리고 반영하지 않는다', async () => {
  const { form, proposal } = await mount(features, [proposals[0]!, { ...proposals[2]!, scopeAnchors: null }]);
  const submit = () => within(form).getByRole<HTMLButtonElement>('button', { name: '선택한 기능 1개 반영' });

  fireEvent.change(within(proposal(1)).getByRole('combobox'), { target: { value: 'add' } });
  expect(submit().disabled).toBe(true);
  expect(within(form).getByText(/기능 조건을 아직 불러올 수 없습니다/)).toBeTruthy();

  fireEvent.change(within(proposal(1)).getByRole('combobox'), { target: { value: '' } });
  fireEvent.change(within(proposal(0)).getByRole('combobox'), { target: { value: 'collaboration' } });
  expect(submit().disabled).toBe(false);
});

it('조건을 따로 뽑지 않던 버전의 제안은 조건이 없어도 반영할 수 있다', async () => {
  const { form, proposal } = await mount(features, [{ ...proposals[2]!, scopeAnchors: null }], {
    sources: [],
    adopted: () => null,
    promptVersion: 'research-v3',
  });
  fireEvent.change(within(proposal(0)).getByRole('combobox'), { target: { value: 'add' } });
  expect(within(form).queryByText(/기능 조건을 아직 불러올 수 없습니다/)).toBeNull();
  expect(within(form).getByRole<HTMLButtonElement>('button', { name: '선택한 기능 1개 반영' }).disabled).toBe(false);
});

it.each([null, '회의 참가자에게 화면을 보여 줍니다.'])(
  '띄어쓰기만 다른 기존 기능을 요약이 %s일 때도 같은 이름의 후보로 보여준다',
  async summary => {
    const { proposal } = await mount(
      [
        { id: 'record', name: '화면 녹화', summary: null },
        { id: 'share', name: '화면공유', summary },
      ],
      [{ name: '화면 공유', summary: '회의 참가자에게 화면을 보여 줍니다.' }]
    );
    const rows = within(within(proposal(0)).getByRole('list', { name: '비교할 기존 기능 후보' })).getAllByRole(
      'listitem'
    );

    expect(within(rows[0]!).getByRole('button', { name: '화면공유 수정 대상으로 선택' })).toBeTruthy();
    expect(within(rows[0]!).getByText('이름이 같습니다.')).toBeTruthy();
  }
);

it.each(['오프라인 모드', '오프라인모드'])(
  '같은 이름의 기능 %s가 있으면 요약을 보여 주고 다른 기능이라고 확인한 뒤에만 새로 추가한다',
  async name => {
    const existingSummary = '네트워크가 끊겨도 문서를 열어 볼 수 있습니다.';
    const { form, proposal, apply } = await mount(
      [{ id: 'offline', name, summary: existingSummary }, features[3]!],
      [{ name: '오프라인 모드', summary: '인터넷 연결 없이도 노트를 작성하고 다시 연결되면 자동으로 동기화합니다.' }]
    );
    const group = within(proposal(0));
    const select = group.getByRole('combobox');
    const submit = () => within(form).getByRole<HTMLButtonElement>('button', { name: '선택한 기능 1개 반영' });
    expect(group.queryByRole('list', { name: '비교할 기존 기능 후보' })).toBeNull();
    expect(group.queryByText(existingSummary)).toBeNull();

    fireEvent.change(select, { target: { value: 'backup' } });
    expect(group.queryByRole('checkbox')).toBeNull();
    expect(submit().disabled).toBe(false);

    fireEvent.change(select, { target: { value: 'add' } });
    const sameName = within(group.getByRole('list', { name: '이름이 같은 기능이 이미 있습니다.' }));
    expect(sameName.getByText(name)).toBeTruthy();
    expect(sameName.getByText(existingSummary)).toBeTruthy();
    expect(submit().disabled).toBe(true);
    fireEvent.submit(form);
    expect(apply).not.toHaveBeenCalled();

    fireEvent.click(group.getByRole('checkbox', { name: '위 기능과 다른 기능이라 새로 추가합니다' }));
    fireEvent.click(submit());
    await screen.findByText('선택한 기능과 근거를 반영했습니다.');
    expect(apply.mock.calls[0]![0].input.selections).toEqual([{ proposal: 0, featureId: null }]);
  }
);

it('같은 이름의 기능이 없으면 안내 없이 새 기능으로 추가한다', async () => {
  const { form, proposal } = await mount();
  fireEvent.change(within(proposal(2)).getByRole('combobox'), { target: { value: 'add' } });

  expect(within(form).queryByText('이름이 같은 기능이 이미 있습니다.')).toBeNull();
  expect(within(form).getByRole<HTMLButtonElement>('button', { name: '선택한 기능 1개 반영' }).disabled).toBe(false);
});

describe('반영하지 않은 선택이 있을 때 새 조사 요청', () => {
  const requestResearch = () => fireEvent.click(screen.getByText('기능 재조사 요청'));
  const discardDialog = () => screen.findByRole('dialog', { name: '고른 내용을 버리고 다시 조사할까요?' });
  const target = (group: HTMLElement) => within(group).getByRole<HTMLSelectElement>('combobox').value;

  it('취소하면 요청하지 않고, 요청이 실패하면 고른 내용으로 반영하며, 성공하면 새 제안을 선택 없이 연다', async () => {
    const start = vi.fn<() => Error | string>().mockReturnValueOnce(new Error('연결 실패')).mockReturnValue('job-2');
    const { form, proposal } = await mount(features, proposals, { sources: [], adopted: () => null, start });
    fireEvent.change(within(proposal(0)).getByRole('combobox'), { target: { value: 'collaboration' } });
    fireEvent.change(within(proposal(2)).getByRole('combobox'), { target: { value: 'add' } });

    requestResearch();
    fireEvent.click(within(await discardDialog()).getByRole('button', { name: '계속 수정' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(start).not.toHaveBeenCalled();
    expect([target(proposal(0)), target(proposal(2))]).toEqual(['collaboration', 'add']);

    requestResearch();
    fireEvent.click(within(await discardDialog()).getByRole('button', { name: '변경 내용 버리기' }));
    await screen.findByText(/조사를 요청하지 못했습니다/);
    expect(start).toHaveBeenCalledTimes(1);
    expect([target(proposal(0)), target(proposal(2))]).toEqual(['collaboration', 'add']);
    expect(within(form).getByRole<HTMLButtonElement>('button', { name: '선택한 기능 2개 반영' }).disabled).toBe(false);

    requestResearch();
    fireEvent.click(within(await discardDialog()).getByRole('button', { name: '변경 내용 버리기' }));
    await screen.findByRole('button', { name: '선택한 기능 0개 반영' });
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('고른 내용이 없거나 이미 반영했으면 묻지 않고 요청한다', async () => {
    const start = vi.fn(() => 'job-1');
    const { form, proposal } = await mount(features, proposals, { sources: [], adopted: () => null, start });
    const select = within(proposal(2)).getByRole('combobox');
    fireEvent.change(select, { target: { value: 'add' } });
    fireEvent.change(select, { target: { value: '' } });
    requestResearch();
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));

    fireEvent.change(within(proposal(2)).getByRole('combobox'), { target: { value: 'add' } });
    fireEvent.click(await within(form).findByRole('button', { name: '선택한 기능 1개 반영' }));
    await screen.findByText('선택한 기능과 근거를 반영했습니다.');
    requestResearch();
    await waitFor(() => expect(start).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('조사 결과에서 빠진 기능', () => {
  it('뺀 기능이 몇 개인지 알리고, 이 화면과 무관한 항목은 말하지 않는다', async () => {
    await mount(features, proposals, {
      sources: [],
      adopted: () => null,
      warnings: ['OMITTED_FEATURE:2', 'OMITTED_TAG:1', 'SPARSE_FACTS'],
    });
    expect(screen.getByText(/형식이나 근거가 맞지 않아/).textContent).toBe(
      '형식이나 근거가 맞지 않아 조사 결과에서 뺀 항목이 있습니다: 기능 2개'
    );
  });

  it('뺀 기능이 없으면 알리지 않는다', async () => {
    await mount(features, proposals, { sources: [], adopted: () => null, warnings: ['OMITTED_TAG:1'] });
    expect(screen.queryByText(/형식이나 근거가 맞지 않아/)).toBeNull();
  });
});

describe('실패한 기능 재조사', () => {
  async function mountFailure(errorCode: string | null, errorMessage: string | null) {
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
                    canApply: false,
                    features,
                    job: {
                      id: 'job-1',
                      status: 'failed',
                      officialUrl: 'https://example.com',
                      errorCode,
                      errorMessage,
                      result: null,
                    },
                    latestApplied: null,
                  },
                },
              });
              observer.complete();
            } else observer.error(new Error('Unexpected operation: ' + operation.operationName));
          })
      ),
    });
    render(
      <ApolloProvider client={client}>
        <ProductFeatureResearchPanel slug="example" />
      </ApolloProvider>
    );
    expect(await screen.findByRole('button', { name: '기능 재조사 요청' })).toHaveProperty('disabled', false);
    return (await screen.findByRole('alert')).textContent;
  }

  it.each([
    [
      'LLM_STRUCTURED_OUTPUT_UNSUPPORTED',
      '현재 LLM 모델은 구조화 응답을 지원하지 않습니다. 구조화 응답 지원 모델을 선택해 주세요.',
    ],
    ['LLM_AUTHENTICATION_FAILED', 'LLM 공급자의 인증 또는 접근 권한을 확인해 주세요.'],
    ['SEARCH_NOT_CONFIGURED', 'Brave 검색 키가 설정되지 않았습니다.'],
  ])('설정이 원인이면 이유를 보여 주고 주소 대신 설정을 확인하게 한다 (%s)', async (code, reason) => {
    const text = await mountFailure(code, reason);
    expect(text).toContain(reason);
    expect(text).toContain('LLM 설정을 확인한 뒤');
    expect(text).not.toContain('주소');
  });

  it('검색 근거를 찾지 못했으면 이유와 주소 확인 안내를 함께 보여 준다', async () => {
    const text = await mountFailure('NO_USABLE_SOURCES', '사용 가능한 검색 근거를 찾지 못했습니다.');
    expect(text).toContain('사용 가능한 검색 근거를 찾지 못했습니다.');
    expect(text).toContain('공식 주소를 확인한 뒤 다시 요청할 수 있습니다.');
  });

  it('잠깐의 장애이면 이유를 보여 주고 같은 주소로 다시 요청하게 한다', async () => {
    const text = await mountFailure('LLM_UNAVAILABLE', 'LLM 호출 중 일시적인 장애가 발생했습니다.');
    expect(text).toBe('LLM 호출 중 일시적인 장애가 발생했습니다. 같은 주소로 다시 요청할 수 있습니다.');
  });

  it('이유가 저장되지 않은 작업은 지금까지의 안내를 보여 준다', async () => {
    expect(await mountFailure(null, null)).toBe(
      '조사를 완료하지 못했습니다. 공식 주소를 확인한 뒤 다시 요청할 수 있습니다.'
    );
  });
});
