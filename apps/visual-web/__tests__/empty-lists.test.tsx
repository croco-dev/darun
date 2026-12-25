// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import ComparisonsPage from '../app/comparisons/page';
import GuidesPage from '../app/guides/page';
import { AppDetail } from '../features/apps/AppDetail';
import { FlowExplorer } from '../features/flows/FlowExplorer';
import { clearSessionJson } from '../features/layout/sessionJson';
import { VISUAL_NAV_AVAILABILITY_PATH } from '../features/layout/visualNavAvailability';
import { RouteFixture } from './fixtures/routeFixture';

const { query, appDetail, related } = vi.hoisted(() => ({
  query: vi.fn(),
  appDetail: { current: null as unknown },
  related: { current: { relatedStatus: 'loaded' } as Record<string, unknown> },
}));
vi.mock('../app/serverContainer', () => ({ container: { serverApolloClient: { query } } }));
vi.mock('../app/VisualLayout', () => ({ VisualLayout: ({ children }: { children: ReactNode }) => children }));
vi.mock('../features/saves/VisualSaveButton', () => ({ VisualSaveButton: () => null }));
vi.mock('../features/collections/SaveButton', () => ({ SaveButton: () => null }));
vi.mock('../features/apps/useAppDetail', () => ({
  useAppDetail: () => ({
    status: 'loaded',
    ...related.current,
    retryRelated: () => {},
    detail: appDetail.current,
  }),
}));

const clients: ApolloClient[] = [];
afterEach(async () => {
  cleanup();
  clearSessionJson();
  vi.unstubAllGlobals();
  query.mockReset();
  related.current = { relatedStatus: 'loaded' };
  await act(async () => clients.splice(0).forEach(client => client.stop()));
});

function mountFlows(route: string, publishedFlows: number, listedFlows = 0) {
  window.history.replaceState(null, '', route);
  const emptyTabs = publishedFlows === 0 ? ['/flows', '/comparisons', '/guides'] : ['/comparisons', '/guides'];
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async path =>
      path === VISUAL_NAV_AVAILABILITY_PATH ? Response.json({ emptyTabs }) : Response.error()
    )
  );
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      () =>
        new Observable(observer => {
          observer.next({
            data: {
              visualFlows: {
                totalCount: listedFlows,
                edges: [],
                pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
              },
            },
          });
          observer.complete();
        })
    ),
  });
  clients.push(client);
  render(
    <RouteFixture>
      <ApolloProvider client={client}>
        <FlowExplorer />
      </ApolloProvider>
    </RouteFixture>
  );
}

it('shows only the way to screens when no flow is published', async () => {
  mountFlows('/flows', 0);
  await screen.findByText('아직 공개된 플로우가 없어요.');
  await waitFor(() => expect(screen.queryByRole('search')).toBeNull());
  expect(screen.queryByRole('group', { name: '플랫폼' })).toBeNull();
  expect(screen.getByRole('link', { name: '화면 둘러보기' }).getAttribute('href')).toBe('/');
});

it('keeps search and filters when flows exist but the filters match none', async () => {
  mountFlows('/flows?platform=IOS', 5);
  await screen.findByText('조건에 맞는 결과가 없어요.');
  expect(screen.getByRole('search')).toBeTruthy();
  expect(screen.getByRole('button', { name: '검색·필터 초기화' })).toBeTruthy();
  expect(screen.queryByRole('link', { name: '화면 둘러보기' })).toBeNull();
});

it('keeps search and filters when the list has flows but the tab availability is still from before they were published', async () => {
  mountFlows('/flows', 0, 3);
  await screen.findByRole('search');
  await act(async () => new Promise(resolve => setTimeout(resolve, 0)));
  expect(screen.queryByRole('search')).not.toBeNull();
});

it('links back to the first page when a later page of a filtered list is empty', async () => {
  mountFlows('/flows?platform=IOS&after=cursor-2&trail=cursor-1', 5, 3);
  await screen.findByText('이 페이지에는 결과가 없어요.');
  expect(screen.getByRole('link', { name: '첫 페이지로' }).getAttribute('href')).toBe('/flows?platform=IOS');
  expect(screen.queryByText('조건에 맞는 결과가 없어요.')).toBeNull();
});

const shot = (id: string) => ({ id, title: id, imageUrl: '/fixture.png', imageAlt: id });

function renderApp(detail: Record<string, unknown>) {
  appDetail.current = {
    id: 'memo',
    slug: 'memo',
    name: '메모',
    summary: '',
    description: null,
    logoUrl: '',
    screenshots: [],
    screenshotTotalCount: 0,
    flows: [],
    flowTotalCount: 0,
    ...detail,
  };
  return render(
    <RouteFixture>
      <AppDetail slug="memo" />
    </RouteFixture>
  ).container;
}

const headings = (container: HTMLElement) => [...container.querySelectorAll('h2')].map(h2 => h2.textContent);
const moreLinks = (container: HTMLElement) =>
  [...container.querySelectorAll('a')].filter(link => link.textContent === '전체 보기');

it('leaves out the flow section and count of an app without flows', () => {
  const container = renderApp({ screenshots: [shot('a'), shot('b')], screenshotTotalCount: 2 });
  expect(container.textContent).not.toContain('플로우');
  expect(headings(container)).toEqual(['화면2']);
  expect(moreLinks(container)).toHaveLength(0);
});

it("offers '전체 보기' only when the app has more screens than it shows", () => {
  const container = renderApp({ screenshots: [shot('a'), shot('b')], screenshotTotalCount: 9 });
  expect(moreLinks(container).map(link => link.getAttribute('href'))).toEqual(['/?product=memo']);
});

it('offers the way to screens when the app has none', () => {
  const container = renderApp({});
  expect(moreLinks(container)).toHaveLength(0);
  expect(
    [...container.querySelectorAll('a')].find(link => link.textContent === '화면 둘러보기')?.getAttribute('href')
  ).toBe('/');
});

it.each([
  { page: 'guides', data: { visualGuides: { nodes: [], next: null } }, title: '아직 공개된 자료집이 없어요.' },
  {
    page: 'comparisons',
    data: { visualScreenshotComparisonIndex: { nodes: [], next: null } },
    title: '아직 공개된 비교 묶음이 없어요.',
  },
])('offers the way to screens on an empty $page list', async ({ page, data, title }) => {
  query.mockResolvedValue({ data });
  const searchParams = Promise.resolve({});
  const element = page === 'guides' ? await GuidesPage({ searchParams }) : await ComparisonsPage({ searchParams });
  const container = document.createElement('div');
  container.innerHTML = renderToStaticMarkup(element);
  expect(container.textContent).toContain(title);
  const links = [...container.querySelectorAll('a')];
  expect(links.map(link => [link.textContent, link.getAttribute('href')])).toEqual([['화면 둘러보기', '/']]);
});

it.each([
  [{ screenshotsFailed: false, flowsFailed: true }, '화면', '플로우'],
  [{ screenshotsFailed: true, flowsFailed: false }, '플로우', '화면'],
])('앱의 목록 하나를 읽지 못해도 읽은 목록은 보여 준다 (%j)', (failed, shown, hidden) => {
  related.current = { relatedStatus: 'error', ...failed };
  appDetail.current = {
    id: 'memo',
    slug: 'memo',
    name: '메모',
    summary: '',
    description: null,
    logoUrl: '',
    screenshots: [{ id: 'shot', imageUrl: '/shot.png', imageAlt: '검색', title: '검색' }],
    screenshotTotalCount: 1,
    flows: [{ id: 'flow', title: '가입', stepCount: 2, coverImageUrl: '/flow.png', coverImageAlt: '가입' }],
    flowTotalCount: 1,
  };
  render(
    <RouteFixture>
      <AppDetail slug="memo" />
    </RouteFixture>
  );

  expect(screen.getByRole('alert').textContent).toContain('연관 목록을 불러오지 못했어요.');
  expect(screen.getByRole('heading', { name: new RegExp(`^${shown}`) })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: new RegExp(`^${hidden}`) })).toBeNull();
});
