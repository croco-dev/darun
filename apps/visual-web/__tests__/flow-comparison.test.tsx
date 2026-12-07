// @vitest-environment jsdom

import { VisualFlowOnDetailDocument } from '@darun/provider-graphql';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import FlowComparisonPage from '../app/flows/compare/page';
import type { InitialFlowDetail } from '../features/flows/useFlowDetail';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../app/serverContainer', () => ({ container: { serverApolloClient: { query } } }));
vi.mock('../app/VisualLayout', () => ({ VisualLayout: ({ children }: { children: ReactNode }) => children }));

afterEach(() => {
  cleanup();
  query.mockReset();
});

function flow(id: string, appName: string, captions: string[], flowType: InitialFlowDetail['flowType'] = 'SEARCH') {
  return {
    id,
    title: '검색하기',
    product: { id: appName, name: appName },
    flowType,
    steps: captions.map((caption, position) => ({
      position,
      caption,
      screenshot: {
        id: `${id}-${position}`,
        imageUrl: `/${id}-${position}.png`,
        imageAlt: `${caption} 화면`,
        title: null,
      },
    })),
  };
}

const notebook = flow('notebook', '메모장', ['검색 누르기', '검색어 입력', '메모 열기']);
const album = flow('album', '사진첩', ['사진 탭 열기', '카테고리 선택', '필터 선택', '결과 확인', '사진 열기']);

function respondWith(...visibleFlows: ReturnType<typeof flow>[]) {
  query.mockImplementation(({ query: document, variables: { id } }) => {
    expect(document).toBe(VisualFlowOnDetailDocument);
    return { data: { visualFlow: visibleFlows.find(item => item.id === id) ?? null } };
  });
}

async function renderPair() {
  const page = await FlowComparisonPage({ searchParams: Promise.resolve({ left: notebook.id, right: album.id }) });
  return render(page);
}

it('단계 수가 다른 두 앱에서 화면과 원래 단계 링크를 각자 바꾼다', async () => {
  respondWith(notebook, album);
  await renderPair();
  const left = within(screen.getByRole('region', { name: /메모장/ }));
  const right = within(screen.getByRole('region', { name: /사진첩/ }));

  const leftNext = left.getByRole('button', { name: '다음 단계' });
  fireEvent.click(leftNext);
  fireEvent.click(leftNext);
  expect(leftNext.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(leftNext);
  expect(left.getByText('메모 열기')).toBeDefined();
  expect(left.getByRole('img', { name: '메모 열기 화면' }).getAttribute('src')).toBe('/notebook-2.png');
  expect(left.getByRole('link', { name: '원래 플로의 3단계 보기' }).getAttribute('href')).toBe(
    '/flows/notebook?step=3'
  );
  expect(right.getByText('사진 탭 열기')).toBeDefined();

  const rightNext = right.getByRole('button', { name: '다음 단계' });
  for (let step = 0; step < 4; step++) fireEvent.click(rightNext);
  expect(right.getByText('사진 열기')).toBeDefined();
  expect(right.getByRole('link', { name: '원래 플로의 5단계 보기' }).getAttribute('href')).toBe('/flows/album?step=5');
  expect(left.getByText('메모 열기')).toBeDefined();
});

it('같은 주소를 다시 열 때 공개 조회에서 빠진 플로를 표시하지 않는다', async () => {
  respondWith(notebook, album);
  const view = await renderPair();
  expect(screen.getByText('사진 탭 열기')).toBeDefined();
  view.unmount();

  respondWith(notebook);
  await renderPair();
  expect(screen.getByText('선택한 플로를 볼 수 없습니다.')).toBeDefined();
  expect(screen.queryByText('사진첩')).toBeNull();
  expect(screen.queryByRole('img', { name: /사진 탭/ })).toBeNull();
  expect(screen.getByText('검색 누르기')).toBeDefined();
  expect(screen.getByRole('link', { name: '다른 플로 선택' }).getAttribute('href')).toBe(
    '/flows/compare?left=notebook'
  );
});

it.each([
  ['다른 유형', flow('album', '사진첩', ['사진 탭 열기'], 'ONBOARDING')],
  ['같은 앱', flow('album', '메모장', ['사진 탭 열기'])],
])('직접 연 주소의 상대 플로가 %s이면 표시하지 않는다', async (_, unavailable) => {
  respondWith(notebook, unavailable);
  await renderPair();
  expect(screen.getByText('같은 유형의 다른 앱 플로를 선택해 주세요.')).toBeDefined();
  expect(screen.queryByText('사진 탭 열기')).toBeNull();
  expect(screen.getByText('검색 누르기')).toBeDefined();
});
