// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { ToastProvider } from '@darun/ui';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAppDetail } from '../features/apps/useAppDetail';
import { useFlowDetail } from '../features/flows/useFlowDetail';
import { ScreenshotDetail } from '../features/screenshots/ScreenshotDetail';
import { useScreenshotDetail } from '../features/screenshots/useScreenshotDetail';

vi.mock('@darun/utils-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/utils-router')>()),
  useNavigate: () => vi.fn(),
}));
// Account save buttons are covered in visual-save-button.test; these tests cover detail loading.
vi.mock('../features/saves/VisualSaveButton', () => ({ VisualSaveButton: () => null }));
vi.mock('../features/saves/useVisualAccount', () => ({ useVisualAccount: () => null }));

const product = {
  id: 'memo',
  name: '메모',
  slug: 'memo',
  summary: '요약',
  description: '앱 설명',
  logoUrl: '',
};
const screenshot = {
  id: 'shot',
  title: '검색 화면',
  imageUrl: '/search.svg',
  imageAlt: '검색',
  visibleText: '저장된 검색 50%_\\\n<em>다시 열기</em>',
  platform: 'WEB' as const,
  screenType: 'SEARCH' as const,
  capturedOn: '2024-02-29',
  appVersion: '3.8.1 beta',
  screenLocale: 'sr-Latn-RS',
  product,
};
const flow = {
  id: 'flow',
  title: '검색 플로',
  description: '플로 설명',
  platform: 'WEB' as const,
  flowType: 'SEARCH' as const,
  stepCount: 1,
  coverScreenshot: screenshot,
  steps: [
    {
      position: 0,
      caption: '검색어 입력',
      branchLabel: null,
      branchTargetScreenshotId: null,
      studyQuestion: null,
      studyExplanation: null,
      studyTargetScreenshotId: null,
      screenshot,
    },
  ],
  product,
};
const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
  vi.restoreAllMocks();
});

const RELATED_REQUESTS = 4;

function fixture(
  primaryState: 'success' | 'missing' | 'error' = 'success',
  patternState: 'empty' | 'examples' | 'old-schema' | 'error' = 'empty'
) {
  const calls: string[] = [];
  const pending: Array<{
    variables: Record<string, unknown>;
    succeed: (data?: Record<string, unknown>) => void;
    fail: () => void;
  }> = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          calls.push(operation.operationName ?? '');
          const send = (data: Record<string, unknown>) => {
            observer.next({ data });
            observer.complete();
          };
          if (
            ['VisualScreenshotOnDetail', 'VisualFlowOnDetail', 'AppDetailOnVisualApps'].includes(
              operation.operationName ?? ''
            )
          ) {
            if (primaryState === 'error') {
              observer.error(new Error('합성 상세 실패'));
              return;
            }
            if (primaryState === 'missing') {
              send({ visualScreenshot: null, visualFlow: null, productBySlug: null });
              return;
            }
          }
          switch (operation.operationName) {
            case 'VisualScreenshotOnDetail':
              send({ visualScreenshot: screenshot });
              break;
            case 'VisualFlowOnDetail':
              send({ visualFlow: flow });
              break;
            case 'AppDetailOnVisualApps':
              send({ productBySlug: product });
              break;
            case 'VisualScreenshotComparisons':
              send({ visualScreenshotComparisons: [] });
              break;
            case 'VisualScreenshotPatternExamples':
              if (patternState === 'error') {
                observer.error(new Error('합성 사례 조회 실패'));
              } else if (patternState === 'old-schema') {
                observer.next({
                  errors: [
                    {
                      message: 'Cannot query field "visualScreenshotPatternExamples" on type "Query".',
                      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
                    },
                  ],
                });
                observer.complete();
              } else {
                send({
                  visualScreenshotPatternExamples: {
                    platform: 'IOS',
                    screenType: 'CHECKOUT',
                    screenshots:
                      patternState === 'examples'
                        ? [
                            {
                              id: 'example-b',
                              imageUrl: '/payment.svg',
                              imageAlt: '상품 B 결제 화면',
                              title: '카드 결제',
                              product: { name: '상품 B' },
                            },
                          ]
                        : [],
                  },
                });
              }
              break;
            case 'TrackVisualScreenshotView':
              send({ trackVisualScreenshotView: { tracked: true } });
              break;
            case 'TrackVisualFlowView':
              send({ trackVisualFlowView: { tracked: true } });
              break;
            default:
              pending.push({
                variables: operation.variables,
                succeed: data =>
                  send(
                    data ?? {
                      visualScreenshot: {
                        id: operation.variables['id'],
                        flows: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } },
                      },
                      visualScreenshots: { totalCount: 0, edges: [] },
                      visualFlows: { totalCount: 0, edges: [] },
                    }
                  ),
                fail: () => observer.error(new Error('합성 연관 목록 실패')),
              });
          }
        })
    ),
  });
  clients.push(client);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApolloProvider client={client}>
        <ToastProvider>{children}</ToastProvider>
      </ApolloProvider>
    );
  }
  return { calls, pending, wrapper: Wrapper };
}

it.each(['screenshot', 'flow', 'app'] as const)(
  '%s 핵심 정보를 연관 응답보다 먼저 표시하고 연관 실패만 재시도한다',
  async kind => {
    const f = fixture();
    const { result } = renderHook(
      () => {
        const shot = useScreenshotDetail('shot');
        const currentFlow = useFlowDetail('flow');
        const app = useAppDetail('memo');
        return kind === 'screenshot' ? shot : kind === 'flow' ? currentFlow : app;
      },
      { wrapper: f.wrapper }
    );
    // The app page reads its flows and its screen list separately; the others read one related query.
    await waitFor(() => expect(f.pending).toHaveLength(RELATED_REQUESTS));
    expect(result.current.status).toBe('loaded');
    expect(result.current.detail).not.toBeNull();
    expect(result.current.relatedStatus).toBe('loading');
    await act(async () => f.pending.forEach(request => request.fail()));
    expect(result.current.status).toBe('loaded');
    expect(result.current.relatedStatus).toBe('error');
    const primaryCalls = f.calls.filter(name =>
      ['VisualScreenshotOnDetail', 'VisualFlowOnDetail', 'AppDetailOnVisualApps'].includes(name)
    );
    await act(async () => result.current.retryRelated());
    const retried = f.pending.slice(RELATED_REQUESTS);
    expect(retried).toHaveLength(kind === 'app' ? 2 : 1);
    expect(result.current.status).toBe('loaded');
    expect(f.calls.filter(name => primaryCalls.includes(name))).toEqual(primaryCalls);
    await act(async () => retried.forEach(request => request.succeed()));
    expect(result.current.relatedStatus).toBe('loaded');
  }
);

it('서버 상세로 최초 렌더하며 hydration 후 핵심 query를 보내지 않는다', async () => {
  const f = fixture();
  const { result } = renderHook(
    () => ({
      shot: useScreenshotDetail('shot', screenshot),
      flow: useFlowDetail('flow', flow),
      app: useAppDetail('memo', product),
    }),
    { wrapper: f.wrapper }
  );
  expect(result.current.shot.detail?.title).toBe('검색 화면');
  expect(result.current.flow.detail?.steps[0].caption).toBe('검색어 입력');
  expect(result.current.app.detail?.name).toBe('메모');
  await waitFor(() => expect(f.pending).toHaveLength(RELATED_REQUESTS));
  expect(f.calls).not.toContain('VisualScreenshotOnDetail');
  expect(f.calls).not.toContain('VisualFlowOnDetail');
  expect(f.calls).not.toContain('AppDetailOnVisualApps');
});

it.each(['missing', 'error'] as const)('핵심 상세 %s 상태는 빈 연관 목록으로 숨기지 않는다', async state => {
  const f = fixture(state);
  const { result } = renderHook(
    () => ({ shot: useScreenshotDetail('shot'), flow: useFlowDetail('flow'), app: useAppDetail('memo') }),
    { wrapper: f.wrapper }
  );
  await waitFor(() => expect(result.current.shot.status).toBe(state === 'missing' ? 'not-found' : 'error'));
  for (const detail of Object.values(result.current)) {
    expect(detail.status).toBe(state === 'missing' ? 'not-found' : 'error');
    expect(detail.detail).toBeNull();
  }
  expect(f.pending).toHaveLength(0);
});

it('다른 상세로 이동하면 이전 연관 응답과 오류는 현재 상세를 바꾸지 않는다', async () => {
  const f = fixture();
  const { result, rerender } = renderHook(({ id }) => useScreenshotDetail(id, { ...screenshot, id, title: id }), {
    wrapper: f.wrapper,
    initialProps: { id: 'old' },
  });
  await waitFor(() => expect(f.pending).toHaveLength(1));
  rerender({ id: 'new' });
  await waitFor(() => expect(f.pending).toHaveLength(2));
  await act(async () => f.pending[0].fail());
  expect(result.current.detail?.title).toBe('new');
  expect(result.current.relatedStatus).toBe('loading');
  await act(async () => f.pending[1].succeed());
  expect(result.current.relatedStatus).toBe('loaded');
  expect(result.current.detail?.title).toBe('new');
});

it('추가 플로 조회가 실패해도 카드를 유지하고 재시도 성공 후 새 카드에서 키보드 탐색을 이어간다', async () => {
  const f = fixture();
  render(<ScreenshotDetail id="shot" initialDetail={screenshot} />, { wrapper: f.wrapper });
  const transcript = screen.getByRole('region', { name: '작성자가 확인한 화면 속 문구' });
  expect(transcript.querySelector('p')?.textContent).toBe(screenshot.visibleText);
  const capture = within(screen.getByLabelText('캡처 정보'));
  expect(capture.getByText(screenshot.capturedOn).getAttribute('datetime')).toBe(screenshot.capturedOn);
  expect(capture.getByText(screenshot.appVersion)).toBeTruthy();
  expect(capture.getByText(screenshot.screenLocale)).toBeTruthy();
  expect(transcript.querySelector('em')).toBeNull();
  const edge = (id: number) => ({
    node: { ...flow, id: `flow-${id}`, title: `플로 ${id}` },
  });
  const firstEdges = Array.from({ length: 8 }, (_, index) => edge(index + 1));
  await waitFor(() => expect(f.pending).toHaveLength(1));
  await act(async () =>
    f.pending[0].succeed({
      visualScreenshot: {
        id: 'shot',
        flows: { edges: firstEdges, pageInfo: { hasNextPage: true, endCursor: 'opaque-first-page-cursor' } },
      },
      visualScreenshots: {
        edges: [{ node: { ...screenshot, id: 'sibling', title: '채팅 화면' } }],
        totalCount: 2,
      },
    })
  );
  const region = within(screen.getByRole('region', { name: '관련 플로우' }));
  const cards = () => {
    const flowList = within(region.getByRole('list'));
    const visibleLinks = flowList.queryAllByRole('link');
    return flowList.getAllByRole('listitem').map(item => {
      const cardLinks = visibleLinks.filter(link => item.contains(link));
      expect(cardLinks).toHaveLength(1);
      return cardLinks[0];
    });
  };
  const siblingLink = () =>
    within(screen.getByRole('region', { name: /^같은 앱의 다른 화면/ })).getByRole('link', { name: /채팅 화면/ });
  const more = region.getByRole('button', { name: '관련 플로우 더 보기' });
  expect(cards()).toHaveLength(8);
  more.focus();
  fireEvent.click(more);
  fireEvent.click(more);
  expect(f.pending).toHaveLength(2);
  expect(f.pending[1].variables).toMatchObject({ flowAfter: 'opaque-first-page-cursor', includeSiblings: false });
  expect(region.getByRole('button', { name: '불러오는 중…' }).getAttribute('aria-disabled')).toBe('true');
  expect(cards()).toHaveLength(8);
  await act(async () => f.pending[1].fail());
  expect(region.getByRole('alert')).toBeDefined();
  expect(cards()).toHaveLength(8);
  expect(siblingLink().getAttribute('href')).toBe('/screenshots/sibling');

  const retry = region.getByRole('button', { name: '관련 플로우 다시 시도' });
  expect(document.activeElement).toBe(retry);
  fireEvent.click(retry);
  expect(f.pending[2].variables).toEqual(f.pending[1].variables);
  await act(async () =>
    f.pending[2].succeed({
      visualScreenshot: {
        id: 'shot',
        flows: { edges: [edge(9)], pageInfo: { hasNextPage: false, endCursor: 'last' } },
      },
    })
  );
  const loadedCards = cards();
  expect(loadedCards.map(card => card.getAttribute('href'))).toEqual(
    Array.from({ length: 9 }, (_, index) => `/flows/flow-${index + 1}`)
  );
  expect(document.activeElement).toBe(loadedCards[8]);
  expect(siblingLink()).toBeDefined();
  expect(region.queryByRole('button', { name: /관련 플로우|불러오는 중/ })).toBeNull();
  expect(region.queryByRole('alert')).toBeNull();
  expect(f.calls).not.toContain('VisualScreenshotOnDetail');
}, 15_000);

it('다른 앱 화면에 조회 기준을 표시하고 각 화면의 상세로 연결한다', async () => {
  const f = fixture('success', 'examples');
  render(<ScreenshotDetail id="shot" initialDetail={{ ...screenshot, platform: 'IOS', screenType: 'CHECKOUT' }} />, {
    wrapper: f.wrapper,
  });
  const region = await screen.findByRole('region', { name: '같은 유형의 다른 앱 화면' });
  expect(within(region).getByText('iOS · 결제 화면')).toBeDefined();
  expect(
    within(region)
      .getByRole('link', { name: /상품 B/ })
      .getAttribute('href')
  ).toBe('/screenshots/example-b');
});

it.each(['old-schema', 'error'] as const)('사례 쿼리 %s 응답이 화면 상세를 막지 않는다', async state => {
  const f = fixture('success', state);
  render(<ScreenshotDetail id="shot" initialDetail={screenshot} />, { wrapper: f.wrapper });
  await waitFor(() => expect(f.calls).toContain('VisualScreenshotPatternExamples'));
  await act(async () => f.pending[0].succeed());
  expect(screen.getByRole('heading', { name: '검색 화면', level: 1 })).toBeDefined();
  if (state === 'error') {
    expect((await screen.findByRole('alert')).textContent).toContain('다른 앱 화면을 불러오지 못했어요.');
  } else {
    expect(screen.queryByRole('region', { name: '같은 유형의 다른 앱 화면' })).toBeNull();
  }
});

describe('화면 상세의 독립 목록 재시도', () => {
  const comparisonData = {
    visualScreenshotComparisons: [
      {
        id: 'group',
        title: '검색 전후',
        purpose: '차이 확인',
        items: ['a', 'b'].map(id => ({ screenshotId: id, label: id, imageUrl: `/${id}.svg`, imageAlt: id })),
      },
    ],
  };
  const exampleData = {
    visualScreenshotPatternExamples: {
      platform: 'IOS',
      screenType: 'CHECKOUT',
      screenshots: [
        { id: 'example-b', imageUrl: '/b.svg', imageAlt: '결제', title: '결제', product: { name: '상품 B' } },
      ],
    },
  };
  const lists = {
    VisualScreenshotComparisons: {
      region: '관련 화면 비교',
      message: '관련 화면 비교를 불러오지 못했어요.',
      retry: '관련 화면 비교 다시 시도',
      field: 'visualScreenshotComparisons',
      data: comparisonData as Record<string, unknown>,
      empty: { visualScreenshotComparisons: [] } as Record<string, unknown>,
    },
    VisualScreenshotPatternExamples: {
      region: '같은 유형의 다른 앱 화면',
      message: '다른 앱 화면을 불러오지 못했어요.',
      retry: '다른 앱 화면 다시 시도',
      field: 'visualScreenshotPatternExamples',
      data: exampleData as Record<string, unknown>,
      empty: { visualScreenshotPatternExamples: null } as Record<string, unknown>,
    },
  };
  type ListOperation = keyof typeof lists;
  const isListOperation = (name: string): name is ListOperation => name in lists;

  async function open(respond: (name: ListOperation, attempt: number) => ApolloLink.Result | Error) {
    const calls: string[] = [];
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            const name = operation.operationName ?? '';
            calls.push(name);
            const result = isListOperation(name)
              ? respond(name, calls.filter(call => call === name).length)
              : {
                  data: {
                    visualScreenshot: {
                      id: 'shot',
                      flows: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } },
                    },
                    visualScreenshots: { totalCount: 0, edges: [] },
                    trackVisualScreenshotView: { tracked: true },
                  },
                };
            if (result instanceof Error) {
              observer.error(result);
              return;
            }
            observer.next(result);
            observer.complete();
          })
      ),
    });
    clients.push(client);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => {
      render(
        <ApolloProvider client={client}>
          <ToastProvider>
            <ScreenshotDetail id="shot" initialDetail={screenshot} />
          </ToastProvider>
        </ApolloProvider>
      );
    });
    return calls;
  }

  it.each(['VisualScreenshotComparisons', 'VisualScreenshotPatternExamples'] as const)(
    '%s만 실패하면 그 목록만 다시 요청하고 나머지는 그대로 둔다',
    async failing => {
      const calls = await open((name, attempt) =>
        name === failing && attempt < 3 ? new Error('합성 조회 실패') : { data: lists[name].data }
      );
      const other =
        failing === 'VisualScreenshotComparisons' ? 'VisualScreenshotPatternExamples' : 'VisualScreenshotComparisons';
      const region = () => within(screen.getByRole('region', { name: lists[failing].region }));
      expect(region().getByRole('alert').textContent).toContain(lists[failing].message);
      const before = calls.length;

      const retry = region().getByRole('button', { name: lists[failing].retry });
      retry.focus();
      await act(async () => fireEvent.click(retry));
      expect(document.activeElement).toBe(retry);
      expect(calls.slice(before)).toEqual([failing]);
      expect(region().getByRole('alert').textContent).toContain(lists[failing].message);

      await act(async () => fireEvent.click(region().getByRole('button', { name: lists[failing].retry })));
      expect(calls.slice(before)).toEqual([failing, failing]);
      expect(region().queryByRole('alert')).toBeNull();
      expect(region().queryByRole('button', { name: lists[failing].retry })).toBeNull();
      expect(screen.getByRole('region', { name: lists[other].region })).toBeTruthy();
      expect(screen.getByRole('heading', { name: '검색 화면', level: 1 })).toBeTruthy();
    },
    15_000
  );

  it.each(['empty', 'old-schema'] as const)('%s 응답에는 다시 시도를 권하지 않는다', async state => {
    await open(name =>
      state === 'empty'
        ? { data: lists[name].empty }
        : {
            errors: [
              {
                message: `Cannot query field "${lists[name].field}" on type "Query".`,
                extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
              },
            ],
          }
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('region', { name: '관련 화면 비교' })).toBeNull();
    expect(screen.queryByRole('region', { name: '같은 유형의 다른 앱 화면' })).toBeNull();
  });
});

it('화면 유형이 없는 상세에서는 다른 앱 사례를 조회하지 않는다', async () => {
  const f = fixture('success', 'examples');
  render(<ScreenshotDetail id="shot" initialDetail={{ ...screenshot, screenType: null }} />, { wrapper: f.wrapper });
  await waitFor(() => expect(f.calls).toContain('VisualSiblingScreenshotsOnDetail'));
  expect(f.calls).not.toContain('VisualScreenshotPatternExamples');
});

it('앱 페이지의 화면 목록은 앱 화면 목록 1페이지와 같은 결과 페이지를 남긴다', async () => {
  const f = fixture();
  const { result } = renderHook(() => useAppDetail('memo', product), { wrapper: f.wrapper });
  await waitFor(() => expect(f.calls).toContain('VisualScreenshotsOnExplorer'));
  const screenshotList = f.pending.find(
    request => request.variables['productSlug'] === 'memo' && 'uiElements' in request.variables
  );
  expect(screenshotList?.variables).toMatchObject({ productSlug: 'memo', first: 25 });
  const ids = Array.from({ length: 25 }, (_, index) => `memo-${index + 1}`);
  await act(async () => {
    screenshotList?.succeed({
      visualScreenshots: {
        totalCount: 40,
        pageInfo: { hasNextPage: true, endCursor: 'memo-25' },
        edges: ids.map(id => ({
          cursor: id,
          node: {
            __typename: 'ProductScreenshot',
            id,
            title: id,
            imageUrl: `/${id}.png`,
            imageAlt: id,
            platform: 'IOS',
            screenType: 'CHECKOUT',
            product: { id: 'memo', name: '메모', slug: 'memo', logoUrl: '', summary: '' },
          },
        })),
      },
    });
  });
  expect(result.current.detail?.screenshots).toHaveLength(24);
  expect(result.current.detail?.screenshotResultPage).toEqual({
    search: 'product=memo',
    ids: ids.slice(0, 24),
    totalCount: 40,
    nextId: 'memo-25',
  });
});
