// @vitest-environment jsdom

import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { VisualLayout } from '../app/VisualLayout';
import WritingExamplesPage from '../app/writing-examples/page';

const { query, location } = vi.hoisted(() => ({ query: vi.fn(), location: { path: '/', search: '' } }));
vi.mock('../app/serverContainer', () => ({ container: { serverApolloClient: { query } } }));
vi.mock('@darun/utils-router', () => ({
  Link: ({ prefetch: _prefetch, ...props }: ComponentProps<'a'> & { prefetch?: boolean }) => <a {...props} />,
  usePathname: () => location.path,
  useSearchParams: () => new URLSearchParams(location.search),
  useRouter: () => ({ push: vi.fn() }),
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

afterEach(() => {
  cleanup();
  query.mockReset();
  location.path = '/';
  location.search = '';
});

async function openPage(href = '/writing-examples') {
  const { pathname, search, searchParams } = new URL(href, 'https://visual.example');
  const params: Record<string, string | string[]> = {};
  for (const key of searchParams.keys()) {
    const values = searchParams.getAll(key);
    params[key] = values.length > 1 ? values : values[0]!;
  }
  location.path = pathname;
  location.search = search;
  render(await WritingExamplesPage({ searchParams: Promise.resolve(params) }));
}

const example = {
  id: 'example-1',
  excerpt: '<b>지운 메모는 되돌릴 수 없어요.</b>',
  productName: '메모함',
  screenshotId: 'shot-1',
  screenshotTitle: '메모 삭제',
  imageAlt: '메모 화면',
};

it('검색어가 있는 화면 목록에서도 검색어 없이 라이팅 사례로 이동한다', () => {
  location.search = '?q=메모&platform=IOS';
  render(<VisualLayout>본문</VisualLayout>);
  const nav = within(screen.getByRole('navigation', { name: 'Visual 탐색' }));
  expect(nav.getByRole('link', { name: '라이팅 사례' }).getAttribute('href')).toBe('/writing-examples');
  expect(nav.getByRole('link', { name: '플로우' }).getAttribute('href')).toBe(
    '/flows?q=%EB%A9%94%EB%AA%A8&platform=IOS'
  );
});

it('같은 의도로 고른 서로 다른 앱의 실제 발췌를 텍스트로 비교하고 출처 화면을 연다', async () => {
  const second = {
    id: 'example-2',
    excerpt: '이 보드를 영구 삭제할까요?',
    productName: '보드',
    screenshotId: 'shot-2',
    screenshotTitle: null,
    imageAlt: '보드 설정의 확인창',
  };
  query.mockResolvedValue({ data: { visualWritingExamples: { nodes: [example, second], next: null } } });

  await openPage();
  expect(screen.getByRole('link', { name: '삭제 전 확인', current: 'page' })).toBeTruthy();
  expect(screen.getByText(example.excerpt).querySelector('b')).toBeNull();
  expect(screen.getByText(second.excerpt)).toBeTruthy();
  expect(screen.getByRole('link', { name: '메모함 · 메모 삭제' }).getAttribute('href')).toBe('/screenshots/shot-1');
  expect(screen.getByRole('link', { name: '보드 · 보드 설정의 확인창' }).getAttribute('href')).toBe(
    '/screenshots/shot-2'
  );
});

it('공유 링크에서 의도와 이전 페이지를 복원하고 의도를 바꿀 때 새 목록의 첫 페이지를 연다', async () => {
  const permissionExample = { ...example, excerpt: '주변 매장을 찾으려면 위치를 허용해 주세요.' };
  const retryExample = { ...example, excerpt: '연결이 끊겼어요. 다시 시도해 주세요.' };
  query.mockImplementation(async ({ variables }) => ({
    data: {
      visualWritingExamples:
        variables.intent === 'PERMISSION_RATIONALE' && variables.after === 'cursor+2'
          ? { nodes: [permissionExample], next: null }
          : variables.intent === 'RETRY_AFTER_FAILURE' && variables.after === null
            ? { nodes: [retryExample], next: null }
            : { nodes: [], next: 'cursor+2' },
    },
  }));

  await openPage('/writing-examples?intent=PERMISSION_RATIONALE&trail=&trail=cursor%2B1&after=cursor%2B2');
  expect(screen.getByRole('link', { name: '권한 요청 이유', current: 'page' })).toBeTruthy();
  expect(screen.getByText(permissionExample.excerpt)).toBeTruthy();
  expect(screen.getByText('3페이지')).toBeTruthy();
  expect(screen.queryByRole('link', { name: '다음' })).toBeNull();
  const previous = screen.getByRole('link', { name: '이전' }).getAttribute('href')!;
  expect(previous).toBe('/writing-examples?intent=PERMISSION_RATIONALE&trail=&after=cursor%2B1');
  const retry = screen.getByRole('link', { name: '실패 후 재시도' }).getAttribute('href')!;

  cleanup();
  await openPage(previous);
  expect(screen.getByRole('link', { name: '다음' }).getAttribute('href')).toBe(
    '/writing-examples?intent=PERMISSION_RATIONALE&trail=&trail=cursor%2B1&after=cursor%2B2'
  );

  cleanup();
  await openPage(retry);
  expect(screen.getByRole('link', { name: '실패 후 재시도', current: 'page' })).toBeTruthy();
  expect(screen.getByText(retryExample.excerpt)).toBeTruthy();
  expect(screen.queryByRole('navigation', { name: '결과 페이지' })).toBeNull();
});

it('잘못된 의도나 커서를 404로 처리하되 네트워크 오류는 정상 빈 목록으로 바꾸지 않는다', async () => {
  await expect(openPage('/writing-examples?intent=UNKNOWN')).rejects.toThrow('NOT_FOUND');
  await expect(openPage('/writing-examples?intent=DELETE_CONFIRMATION&intent=RETRY_AFTER_FAILURE')).rejects.toThrow(
    'NOT_FOUND'
  );
  query.mockRejectedValueOnce(
    new CombinedGraphQLErrors({
      errors: [{ message: '잘못된 페이지 주소', extensions: { code: 'product/invalid-args' } }],
    })
  );
  await expect(openPage('/writing-examples?after=bad')).rejects.toThrow('NOT_FOUND');

  const networkError = new Error('network unavailable');
  query.mockRejectedValueOnce(networkError);
  await expect(openPage()).rejects.toBe(networkError);
});
