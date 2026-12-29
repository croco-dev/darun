// @vitest-environment jsdom

import { ApolloClient, ApolloLink, HttpLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { VisualFlowOnDetailDocument } from '@darun/provider-graphql';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { type ReactNode, useMemo, useSyncExternalStore } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FlowComparisonPage from '../app/flows/compare/page';
import { flowSchemaCompatibility } from '../features/flows/flowSchemaCompatibility';
import type { InitialFlowDetail } from '../features/flows/useFlowDetail';

const clients: ApolloClient[] = [];
const visibleFlows = new Map<string, ReturnType<typeof flow>>();
const address = vi.hoisted(() => ({ listeners: new Set<() => void>() }));
vi.mock('@darun/utils-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/utils-router')>()),
  useSearchParams: () => {
    const search = useSyncExternalStore(
      onChange => {
        address.listeners.add(onChange);
        return () => address.listeners.delete(onChange);
      },
      () => window.location.search
    );
    return useMemo(() => new URLSearchParams(search), [search]);
  },
}));
vi.mock('../app/VisualLayout', () => ({ VisualLayout: ({ children }: { children: ReactNode }) => children }));

const replaceState = window.history.replaceState.bind(window.history);
beforeEach(() => {
  // The router re-renders readers of the address after a native replaceState.
  vi.spyOn(window.history, 'replaceState').mockImplementation((...args) => {
    replaceState(...args);
    address.listeners.forEach(notify => notify());
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  replaceState(null, '', '/');
  clients.splice(0).forEach(client => client.stop());
  visibleFlows.clear();
});

function flow(id: string, appName: string, captions: string[], flowType: InitialFlowDetail['flowType'] = 'SEARCH') {
  const steps = captions.map((caption, position) => ({
    position,
    caption,
    branchLabel: null as string | null,
    studyQuestion: null,
    studyExplanation: null,
    studyTargetScreenshotId: null,
    branchTargetScreenshotId: null as string | null,
    screenshot: {
      id: `${id}-${position}`,
      imageUrl: `/${id}-${position}.png`,
      imageAlt: `${caption} 화면`,
      title: null,
    },
  }));
  return {
    id,
    title: '검색하기',
    description: '',
    platform: 'WEB' as const,
    product: { id: appName, name: appName, slug: id, summary: '', logoUrl: '' },
    flowType,
    steps,
    stepCount: steps.length,
    coverScreenshot: steps[0].screenshot,
  };
}

const notebook = flow('notebook', '메모장', ['검색 누르기', '검색어 입력', '메모 열기']);
const album = flow('album', '사진첩', ['사진 탭 열기', '카테고리 선택', '필터 선택', '결과 확인', '사진 열기']);

function respondWith(...flows: ReturnType<typeof flow>[]) {
  visibleFlows.clear();
  for (const item of flows) visibleFlows.set(item.id, item);
}

function createClient() {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'VisualFlowOnDetail') {
            observer.next({ data: { visualFlow: visibleFlows.get(operation.variables['id']) ?? null } });
          } else if (operation.operationName === 'VisualFlowsOnExplorer') {
            observer.next(
              operation.variables['after'] === 'expired'
                ? { errors: [{ message: 'pagination/invalid-cursor' }] }
                : {
                    data: {
                      visualFlows: {
                        edges: [...visibleFlows.values()].map(node => ({ cursor: node.id, node })),
                        pageInfo: { hasNextPage: true, endCursor: 'next-page' },
                        totalCount: 30,
                      },
                    },
                  }
            );
          } else {
            observer.error(new Error(`예상하지 않은 요청: ${operation.operationName}`));
          }
          observer.complete();
        })
    ),
  });
  clients.push(client);
  return client;
}

async function renderPair(client = createClient()) {
  const page = await FlowComparisonPage({ searchParams: Promise.resolve({ left: notebook.id, right: album.id }) });
  return render(<ApolloProvider client={client}>{page}</ApolloProvider>);
}

it.each([200, 400])('기존 API의 분기 필드 검증 오류(%s)에서만 단계 목록을 다시 읽는다', async status => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async (_url, init) => {
    if (typeof init?.body !== 'string') throw new Error('Expected a JSON request body');
    const { query } = JSON.parse(init.body);
    const missing = ['branchLabel', 'branchTargetScreenshotId'].filter(field => query.includes(field));
    if (missing.length)
      return Response.json(
        {
          errors: missing.map(field => ({
            message: `Cannot query field "${field}" on type "VisualFlowStep".`,
            extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
          })),
        },
        { status }
      );
    return Response.json({
      data: {
        visualFlow: {
          ...notebook,
          steps: notebook.steps.map(({ screenshot, position, caption }) => ({ screenshot, position, caption })),
        },
      },
    });
  });
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: flowSchemaCompatibility.concat(new HttpLink({ uri: 'http://127.0.0.1/graphql', fetch })),
  });
  clients.push(client);
  const options = {
    query: VisualFlowOnDetailDocument,
    variables: { id: notebook.id },
    fetchPolicy: 'no-cache' as const,
  };
  expect((await client.query(options)).data?.visualFlow?.steps).toEqual(notebook.steps);
  expect(fetch).toHaveBeenCalledTimes(2);
  fetch.mockResolvedValueOnce(Response.json({ errors: [{ message: '권한 오류', extensions: { code: 'FORBIDDEN' } }] }));
  await expect(client.query(options)).rejects.toThrow('권한 오류');
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('비교 패널에서 기본 경로와 거절 경로를 따로 탐색한다', async () => {
  const checkout = flow('notebook', '결제 앱', ['신청', '성공', '거절']);
  checkout.steps[0].branchLabel = '승인 거절';
  checkout.steps[0].branchTargetScreenshotId = checkout.steps[2].screenshot.id;
  respondWith(checkout, album);
  await renderPair();
  const panel = within(await screen.findByRole('region', { name: /결제 앱/ }));
  const next = panel.getByRole('button', { name: '다음 단계' });
  fireEvent.click(next);
  expect(next.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(panel.getByRole('button', { name: '이전 단계' }));
  fireEvent.click(panel.getByRole('button', { name: '승인 거절' }));
  expect(panel.getByText('거절')).toBeDefined();
  expect(document.activeElement).toBe(panel.getByText('3 / 3'));
  fireEvent.click(panel.getByRole('button', { name: '이전 단계' }));
  expect(panel.getByText('신청')).toBeDefined();
});
it('단계 수가 다른 두 앱에서 화면과 원래 단계 링크를 각자 바꾼다', async () => {
  respondWith(notebook, album);
  await renderPair();
  const left = within(await screen.findByRole('region', { name: /메모장/ }));
  const right = within(await screen.findByRole('region', { name: /사진첩/ }));

  const leftNext = left.getByRole('button', { name: '다음 단계' });
  fireEvent.click(leftNext);
  fireEvent.click(leftNext);
  expect(leftNext.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(leftNext);
  expect(left.getByText('메모 열기')).toBeDefined();
  expect(left.getByRole('img', { name: '메모 열기 화면' }).getAttribute('src')).toBe('/notebook-2.png');
  expect(left.getByRole('link', { name: '원래 플로우의 3단계 보기' }).getAttribute('href')).toBe(
    '/flows/notebook?step=3'
  );
  expect(right.getByText('사진 탭 열기')).toBeDefined();

  const rightNext = right.getByRole('button', { name: '다음 단계' });
  for (let step = 0; step < 4; step++) fireEvent.click(rightNext);
  expect(right.getByText('사진 열기')).toBeDefined();
  expect(right.getByRole('link', { name: '원래 플로우의 5단계 보기' }).getAttribute('href')).toBe(
    '/flows/album?step=5'
  );
  expect(left.getByText('메모 열기')).toBeDefined();
});

it('같은 주소를 다시 열 때 공개 조회에서 빠진 플로를 표시하지 않는다', async () => {
  respondWith(notebook, album);
  const client = createClient();
  const view = await renderPair(client);
  expect(await screen.findByText('사진 탭 열기')).toBeDefined();
  view.unmount();

  respondWith(notebook);
  await renderPair(client);
  expect(await screen.findByText('선택한 플로우를 볼 수 없습니다.')).toBeDefined();
  expect(screen.queryByText('사진첩')).toBeNull();
  expect(screen.queryByRole('img', { name: /사진 탭/ })).toBeNull();
  expect(screen.getByText('검색 누르기')).toBeDefined();
  expect(screen.getByRole('link', { name: '다른 플로우 선택' }).getAttribute('href')).toBe(
    '/flows/compare?left=notebook'
  );
});

it.each([
  ['다른 유형', flow('album', '사진첩', ['사진 탭 열기'], 'ONBOARDING')],
  ['같은 앱', flow('album', '메모장', ['사진 탭 열기'])],
])('직접 연 주소의 상대 플로가 %s이면 표시하지 않는다', async (_, unavailable) => {
  respondWith(notebook, unavailable);
  await renderPair();
  expect(await screen.findByText('같은 유형의 다른 앱 플로우를 선택해 주세요.')).toBeDefined();
  expect(screen.queryByText('사진 탭 열기')).toBeNull();
  expect(screen.getByText('검색 누르기')).toBeDefined();
});

it('후보 조회가 실패해도 기준 플로를 유지하고 첫 후보 페이지로 돌아갈 수 있다', async () => {
  respondWith(notebook);
  const page = await FlowComparisonPage({ searchParams: Promise.resolve({ left: notebook.id, after: 'expired' }) });
  render(<ApolloProvider client={createClient()}>{page}</ApolloProvider>);
  expect(await screen.findByText('비교할 플로우를 불러오지 못했습니다.')).toBeDefined();
  expect(screen.getByText('검색 누르기')).toBeDefined();
  expect(screen.getByRole('link', { name: '후보 처음으로' }).getAttribute('href')).toBe('/flows/compare?left=notebook');
});

it('브라우저가 이전 문서를 복원하면 공개 조회를 다시 실행한다', async () => {
  respondWith(notebook, album);
  await renderPair();
  expect(await screen.findByText('사진 탭 열기')).toBeDefined();
  respondWith(notebook);
  fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }));
  expect(await screen.findByText('선택한 플로우를 볼 수 없습니다.')).toBeDefined();
  expect(screen.queryByText('사진 탭 열기')).toBeNull();
});

describe('비교하던 단계의 주소', () => {
  async function openAddress(search: string) {
    replaceState(null, '', `/flows/compare${search}`);
    const page = await FlowComparisonPage({
      searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(search))),
    });
    return render(<ApolloProvider client={createClient()}>{page}</ApolloProvider>);
  }
  const panel = async (name: RegExp) => within(await screen.findByRole('region', { name }));

  it('양쪽 단계를 방문 기록 없이 주소에 남기고 같은 주소를 열면 복원한다', async () => {
    respondWith(notebook, album);
    const view = await openAddress('?left=notebook&right=album');
    const entries = window.history.length;
    const leftNext = (await panel(/메모장/)).getByRole('button', { name: '다음 단계' });
    fireEvent.click(leftNext);
    fireEvent.click(leftNext);
    fireEvent.click((await panel(/사진첩/)).getByRole('button', { name: '다음 단계' }));
    expect(window.location.search).toBe('?left=notebook&right=album&leftStep=3&rightStep=2');
    expect(window.history.length).toBe(entries);

    view.unmount();
    await openAddress(window.location.search);
    expect((await panel(/메모장/)).getByText('3 / 3')).toBeDefined();
    const right = await panel(/사진첩/);
    expect(right.getByText('2 / 5')).toBeDefined();
    fireEvent.click(right.getByRole('button', { name: '이전 단계' }));
    expect(window.location.search).toBe('?left=notebook&right=album&leftStep=3');
  });

  it.each(['0', '4', '-1', '1.5', 'abc', ''])('없는 단계 번호 "%s"는 첫 단계로 연다', async step => {
    respondWith(notebook, album);
    await openAddress(`?left=notebook&right=album&leftStep=${step}&rightStep=2`);
    expect((await panel(/메모장/)).getByText('1 / 3')).toBeDefined();
    expect((await panel(/사진첩/)).getByText('2 / 5')).toBeDefined();
  });

  it('상대를 다시 고르면 기준 단계는 유지하고 이전 상대의 단계는 버린다', async () => {
    respondWith(notebook);
    await openAddress('?left=notebook&right=album&leftStep=2&rightStep=4');
    expect((await screen.findByRole('link', { name: '다른 플로우 선택' })).getAttribute('href')).toBe(
      '/flows/compare?left=notebook&leftStep=2'
    );
    cleanup();
    respondWith(notebook, album);
    await openAddress('?left=notebook&leftStep=2');
    expect((await screen.findByRole('link', { name: /사진첩/ })).getAttribute('href')).toBe(
      '/flows/compare?left=notebook&right=album&leftStep=2'
    );
    expect(screen.getByRole('link', { name: '다음 후보 보기' }).getAttribute('href')).toBe(
      '/flows/compare?left=notebook&after=next-page&leftStep=2'
    );
    cleanup();
    await openAddress('?left=notebook&after=expired&leftStep=2');
    expect((await screen.findByRole('link', { name: '후보 처음으로' })).getAttribute('href')).toBe(
      '/flows/compare?left=notebook&leftStep=2'
    );
  });
});
