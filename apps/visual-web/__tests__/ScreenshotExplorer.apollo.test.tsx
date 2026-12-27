// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { AppExplorer } from '../features/apps/AppExplorer';
import { useAppExplorer } from '../features/apps/useAppExplorer';
import { FlowExplorer } from '../features/flows/FlowExplorer';
import { useFlowExplorer } from '../features/flows/useFlowExplorer';
import { screenshotSearchSchemaCompatibility } from '../features/screenshots/screenshotDetailSchemaCompatibility';
import { ScreenshotExplorer } from '../features/screenshots/ScreenshotExplorer';
import { ScreenshotStage } from '../features/screenshots/ScreenshotStage';
import { useScreenshotExplorer } from '../features/screenshots/useScreenshotExplorer';
import { navigate, RouteFixture, subscribe } from './fixtures/routeFixture';

// Account save state needs a signed-in session; these tests cover list rendering and paging.
vi.mock('../features/saves/VisualSaveButton', () => ({ VisualSaveButton: () => null }));
// Filter counts are one session-wide read with their own tests; here every filter stays available unless a test sets them.
const filterCounts = vi.hoisted(() => ({ current: undefined as ReadonlyMap<string, number> | undefined }));
vi.mock('../features/screenshots/screenshotFilterAvailability', async importOriginal => ({
  ...(await importOriginal<typeof import('../features/screenshots/screenshotFilterAvailability')>()),
  useScreenshotFilterCounts: () => filterCounts.current,
}));
vi.mock('../features/layout/visualNavAvailability', () => ({ useEmptyVisualTabs: () => new Set() }));

const EMPTY_RESULTS = /^(조건에 맞는 결과가 없어요\.|아직 공개된 .+ 없어요\.)$/;
const PLATFORM_LABELS: Record<string, string> = { '': '전체', WEB: '웹', IOS: 'iOS', ANDROID: 'Android' };
function chooseFilter(label: string, value: string) {
  if (label === '플랫폼') {
    const group = screen.getByRole('group', { name: '플랫폼' });
    fireEvent.click(within(group).getByRole('button', { name: PLATFORM_LABELS[value] }));
    return;
  }
  fireEvent.change(screen.getByRole('combobox', { name: label }), { target: { value } });
}

const clients: ApolloClient[] = [];
afterEach(async () => {
  vi.useRealTimers();
  cleanup();
  await act(async () => clients.splice(0).forEach(client => client.stop()));
  vi.restoreAllMocks();
  filterCounts.current = undefined;
});

async function mountFlowPagination() {
  window.history.replaceState(null, '', '/flows?q=A');
  const pending: Array<{
    query: string;
    succeed: (title?: string) => void;
    fail: () => void;
  }> = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const query = String(operation.variables.query);
          const more = operation.variables.after != null;
          const id = `${query}-${more ? '2' : '1'}`;
          const succeed = (title = `플로 ${id}`) => {
            observer.next({
              data: {
                visualFlows: {
                  totalCount: 2,
                  edges: [
                    {
                      cursor: id,
                      node: {
                        __typename: 'ProductFlow',
                        id,
                        title,
                        description: '',
                        platform: 'WEB',
                        flowType: 'SIGN_UP',
                        stepCount: 1,
                        coverScreenshot: {
                          __typename: 'ProductScreenshot',
                          id: `cover-${id}`,
                          imageUrl: '/fixture.svg',
                          imageAlt: '합성 화면',
                        },
                        product: {
                          __typename: 'Product',
                          id: `product-${query}`,
                          name: `서비스 ${query}`,
                          slug: query,
                          logoUrl: '',
                        },
                      },
                    },
                  ],
                  pageInfo: { hasNextPage: !more, endCursor: id },
                },
              },
            });
            observer.complete();
          };
          if (more)
            pending.push({
              query,
              succeed,
              fail: () => observer.error(new Error(`합성 ${query} 더보기 실패`)),
            });
          else succeed();
        })
    ),
  });
  clients.push(client);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await act(async () =>
    render(
      <RouteFixture>
        <ApolloProvider client={client}>
          <FlowExplorer />
        </ApolloProvider>
      </RouteFixture>
    )
  );
  return pending;
}

async function switchFlowSearch(query: string) {
  await act(async () => navigate(`/flows?q=${query}`));
  expect(screen.getByText(`플로 ${query}-1`)).toBeTruthy();
}

const pageLink = (name: string) => screen.getByRole<HTMLAnchorElement>('link', { name });
const followLink = async (name: string) => {
  const href = pageLink(name).getAttribute('href')!;
  await act(async () => navigate(href));
};

it('플로우 목록은 다음 페이지를 주소에 남기고 이전 페이지로 돌아갈 수 있다', async () => {
  const pending = await mountFlowPagination();
  expect(screen.getByText('플로 A-1')).toBeTruthy();
  expect(screen.queryByRole('link', { name: '이전' })).toBeNull();
  expect(screen.getByText('1페이지')).toBeTruthy();

  await followLink('다음');
  expect(new URLSearchParams(window.location.search).get('after')).toBe('A-1');
  await act(async () => pending[0].succeed());
  expect(await screen.findByText('플로 A-2')).toBeTruthy();
  expect(screen.queryByText('플로 A-1')).toBeNull();
  expect(screen.getByText('2페이지')).toBeTruthy();

  await followLink('이전');
  const params = new URLSearchParams(window.location.search);
  expect(params.has('after')).toBe(false);
  expect(params.has('trail')).toBe(false);
  expect(params.get('q')).toBe('A');
  expect(await screen.findByText('플로 A-1')).toBeTruthy();
}, 15_000);

it('이전 조건의 다음 페이지 응답이 새 조건의 목록을 바꾸지 않는다', async () => {
  const pending = await mountFlowPagination();
  await followLink('다음');
  await switchFlowSearch('B');
  await act(async () => pending[0].succeed());
  expect(screen.queryByText('플로 A-2')).toBeNull();
  expect(screen.getByText('플로 B-1')).toBeTruthy();
});

it('다음 페이지를 불러오지 못하면 다시 시도하거나 첫 페이지로 돌아갈 수 있다', async () => {
  const pending = await mountFlowPagination();
  await followLink('다음');
  await act(async () => pending[0].fail());
  expect(screen.getByRole('alert').textContent).toContain('플로우를 불러오지 못했어요');
  expect(pageLink('첫 페이지로').getAttribute('href')).toBe('/flows?q=A');
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await act(async () => pending[1].succeed());
  expect(await screen.findByText('플로 A-2')).toBeTruthy();
});

function mount(
  route = '/',
  consumer: 'screenshots' | 'flows' | 'apps' = 'screenshots',
  controls?: ReactNode,
  pendingSearch?: Array<() => void>,
  catalogApps?: Array<{ id: string; name: string; slug: string }>,
  appSuggestionError?: { message: string; extensions: { code: string } }
) {
  window.history.replaceState(null, '', route);
  const requests: Array<{
    operation: string | undefined;
    variables: Record<string, unknown>;
  }> = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(operation => {
      requests.push({
        operation: operation.operationName,
        variables: { ...operation.variables },
      });
      return new Observable(observer => {
        if (operation.operationName === 'VisualAppSuggestionsOnAppExplorer') {
          if (appSuggestionError) {
            observer.next({ errors: [appSuggestionError] });
            observer.complete();
            return;
          }
          const { query, first } = operation.variables;
          const apps = catalogApps ?? [
            {
              id: 'synthetic-7',
              name: '합성 서비스',
              slug: 'synthetic-service',
            },
          ];
          const completeSearch = () => {
            observer.next({
              data: {
                visualAppSuggestions: apps
                  .filter(app => app.name.includes(String(query)) || app.slug.includes(String(query)))
                  .slice(0, Number(first))
                  .map(app => ({
                    __typename: 'Product',
                    ...app,
                    logoUrl: '',
                  })),
              },
            });
            observer.complete();
          };
          if (pendingSearch) pendingSearch.push(completeSearch);
          else completeSearch();
          return;
        } else {
          const field =
            operation.operationName === 'VisualFlowsOnExplorer'
              ? 'visualFlows'
              : operation.operationName === 'VisualAppsOnCatalog'
                ? 'visualApps'
                : 'visualScreenshots';
          const apps = (catalogApps ?? []).filter(app =>
            operation.variables.productSlug
              ? app.slug === operation.variables.productSlug
              : !operation.variables.query || app.name.includes(String(operation.variables.query))
          );
          observer.next({
            data: {
              [field]: {
                // The flow list hides its search until a flow is published, so the flow catalog always has one.
                totalCount: field === 'visualFlows' ? Math.max(apps.length, 1) : apps.length,
                edges: apps.map(app => ({
                  cursor: app.id,
                  node: {
                    __typename: 'Product',
                    ...app,
                    summary: '',
                    logoUrl: '',
                    screenshotCount: 1,
                    previewScreenshots: [
                      {
                        __typename: 'ProductScreenshot',
                        id: `screen-${app.id}`,
                        imageUrl: '/fixture.svg',
                        imageAlt: app.name,
                        title: app.name,
                        platform: 'WEB',
                        screenType: 'HOME',
                      },
                    ],
                  },
                })),
                pageInfo: {
                  hasNextPage: false,
                  hasPreviousPage: false,
                  startCursor: null,
                  endCursor: null,
                },
              },
            },
          });
        }
        observer.complete();
      });
    }),
  });
  clients.push(client);
  render(
    <RouteFixture>
      <ApolloProvider client={client}>
        {consumer === 'apps' ? <AppExplorer /> : consumer === 'flows' ? <FlowExplorer /> : <ScreenshotExplorer />}
        {controls}
      </ApolloProvider>
    </RouteFixture>
  );
  return requests;
}

const input = () => screen.getByRole<HTMLInputElement>('combobox', { name: '화면 검색' });
const variables = {
  query: null,
  platform: null,
  screenType: null,
  uiElements: null,
  productSlug: null,
  includeRelaxations: true,
  first: 25,
  after: null,
};

it.each([
  { from: '/apps?q=first', away: '/apps?q=other', settleFirst: false },
  { from: '/apps?q=first', away: '/apps?q=other', settleFirst: true },
])('returning to $from reads current catalog pages, old response settled: $settleFirst', async options => {
  window.history.replaceState(null, '', options.from);
  const requests: Array<(name?: string) => void> = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName !== 'VisualAppsOnCatalog') {
            observer.next({
              data: { visualScreenshots: { edges: [], pageInfo: { endCursor: null, hasNextPage: false } } },
            });
            observer.complete();
            return;
          }
          requests.push(name => {
            const node = {
              __typename: 'Product',
              id: 'original',
              name,
              slug: 'original',
              summary: '',
              logoUrl: '',
              screenshotCount: 1,
              previewScreenshots: [
                {
                  __typename: 'ProductScreenshot',
                  id: 'screen',
                  imageUrl: '/fixture.svg',
                  imageAlt: '',
                  title: '화면',
                  platform: 'WEB',
                  screenType: 'HOME',
                },
              ],
            };
            observer.next({
              data: {
                visualApps: {
                  edges: name ? [{ cursor: 'first', node }] : [],
                  pageInfo: { endCursor: null, hasNextPage: false, startCursor: null, hasPreviousPage: false },
                  totalCount: name ? 1 : 0,
                },
              },
            });
            observer.complete();
          });
        })
    ),
  });
  clients.push(client);
  render(
    <RouteFixture>
      <ApolloProvider client={client}>
        <AppExplorer />
      </ApolloProvider>
    </RouteFixture>
  );
  expect(requests).toHaveLength(1);
  if (options.settleFirst) {
    await act(async () => requests[0]('이전 공개 앱'));
    expect(screen.getAllByText('이전 공개 앱').length).toBeGreaterThan(0);
  }

  await act(async () => navigate(options.away));
  await act(async () => navigate(options.from));
  expect(screen.queryByText('이전 공개 앱')).toBeNull();
  expect(requests).toHaveLength(3);
  if (!options.settleFirst) await act(async () => requests[0]('이전 공개 앱'));
  expect(screen.queryByText('이전 공개 앱')).toBeNull();
  await act(async () => requests[2]('현재 공개 앱'));
  expect(screen.getByText('현재 공개 앱')).toBeTruthy();
  await act(async () => requests[1]('이전 공개 앱'));
  expect(screen.queryByText('이전 공개 앱')).toBeNull();
  expect(screen.getByText('현재 공개 앱')).toBeTruthy();
});

const filterCases = [
  { label: '플랫폼', value: 'IOS', param: 'platform', variables: { platform: 'IOS' } },
  { label: '화면 유형', value: 'SIGN_IN', param: 'screenType', variables: { screenType: 'SIGN_IN' } },
  { label: 'UI 요소', value: 'BUTTON', param: 'element', variables: { uiElements: ['BUTTON'] } },
];

for (const filter of filterCases) {
  it(`${filter.label}: choosing a filter searches with the typed words too`, async () => {
    const requests = mount();
    await screen.findByText(EMPTY_RESULTS);
    fireEvent.change(input(), { target: { value: '결제 화면 초안' } });
    chooseFilter(filter.label, filter.value);
    await waitFor(() =>
      expect(requests.at(-1)?.variables).toEqual({ ...variables, ...filter.variables, query: '결제 화면 초안' })
    );
    expect(input().value).toBe('결제 화면 초안');
    expect(Object.fromEntries(new URLSearchParams(window.location.search))).toEqual({
      q: '결제 화면 초안',
      [filter.param]: filter.value,
    });
    fireEvent.change(input(), { target: { value: '결제 화면 최신' } });
    fireEvent.submit(screen.getByRole('search'));
    await waitFor(() =>
      expect(requests.at(-1)?.variables).toEqual({ ...variables, ...filter.variables, query: '결제 화면 최신' })
    );
    expect(window.location.pathname + window.location.search).toBe(
      `/?q=%EA%B2%B0%EC%A0%9C+%ED%99%94%EB%A9%B4+%EC%B5%9C%EC%8B%A0&${filter.param}=${filter.value}`
    );
    expect(input().value).toBe('결제 화면 최신');
  });

  it(`${filter.label}: removing the last individual filter searches with the typed words`, async () => {
    const requests = mount(`/?${filter.param}=${filter.value}`);
    await screen.findByText(EMPTY_RESULTS);
    fireEvent.change(input(), { target: { value: '돌아온 초안' } });
    chooseFilter(filter.label, '');
    await waitFor(() => expect(requests.at(-1)?.variables).toEqual({ ...variables, query: '돌아온 초안' }));
    expect(Object.fromEntries(new URLSearchParams(window.location.search))).toEqual({ q: '돌아온 초안' });
    expect(input().value).toBe('돌아온 초안');
    expect(await screen.findByText('조건에 맞는 결과가 없어요.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '검색·필터 초기화' }));
    expect(input().value).toBe('');
    expect(window.location.search).toBe('');
  });
}

it('typing without choosing a filter or searching leaves the list as it was', async () => {
  mount();
  await screen.findByText(EMPTY_RESULTS);
  fireEvent.change(input(), { target: { value: '아직 미제출' } });
  expect(window.location.search).toBe('');
  expect(screen.getByText('아직 공개된 화면이 없어요.')).toBeTruthy();
  expect(screen.queryByText('조건에 맞는 결과가 없어요.')).toBeNull();
});

it.each(filterCases)('$label changes replace the applied query with what the field shows', async filter => {
  const requests = mount('/?q=기존검색');
  await screen.findByText(EMPTY_RESULTS);
  expect(input().value).toBe('기존검색');
  fireEvent.change(input(), { target: { value: '아직 미제출' } });
  chooseFilter(filter.label, filter.value);
  await waitFor(() =>
    expect(requests.at(-1)?.variables).toEqual({ ...variables, ...filter.variables, query: '아직 미제출' })
  );
  expect(input().value).toBe('아직 미제출');
  expect(new URLSearchParams(window.location.search).get('q')).toBe('아직 미제출');

  fireEvent.change(input(), { target: { value: '' } });
  chooseFilter(filter.label, '');
  await waitFor(() => expect(requests.at(-1)?.variables).toEqual(variables));
  expect(input().value).toBe('');
  expect(window.location.search).toBe('');
});

it.each([
  { consumer: 'screenshots', path: '/', label: '화면 검색' },
  { consumer: 'flows', path: '/flows', label: '플로우 검색' },
] as const)('removing the service filter on $path searches with the typed words', async ({ consumer, path, label }) => {
  const requests = mount(`${path}?product=fixture-app`, consumer);
  await screen.findByText(EMPTY_RESULTS);
  const search = screen.getByRole<HTMLInputElement>('combobox', { name: label });
  fireEvent.change(search, { target: { value: '리뷰' } });
  fireEvent.click(screen.getByRole('button', { name: 'fixture-app 서비스 필터 해제' }));
  await waitFor(() => expect(requests.at(-1)?.variables).toMatchObject({ query: '리뷰', productSlug: null }));
  expect(Object.fromEntries(new URLSearchParams(window.location.search))).toEqual({ q: '리뷰' });
  expect(search.value).toBe('리뷰');
});

it('applies the chosen language at once and keeps both capture filters across filter changes and history', async () => {
  const requests = mount('/?platform=ANDROID&capturePeriod=LAST_YEAR');
  await screen.findByText(EMPTY_RESULTS);
  fireEvent.change(input(), { target: { value: '아직 미제출' } });
  const language = screen.getByRole<HTMLSelectElement>('combobox', { name: '화면 언어' });
  expect([...language.options].map(option => option.value)).toEqual(['', 'ko', 'en', 'ja', 'zh']);
  fireEvent.change(language, { target: { value: 'ko' } });
  await waitFor(() =>
    expect(requests.at(-1)?.variables).toMatchObject({
      capturePeriod: 'LAST_YEAR',
      screenLanguage: 'ko',
      platform: 'ANDROID',
      query: '아직 미제출',
    })
  );
  expect(input().value).toBe('아직 미제출');
  const saved = window.location.pathname + window.location.search;
  fireEvent.change(screen.getByRole('combobox', { name: '촬영 시점' }), { target: { value: 'UNKNOWN' } });
  await waitFor(() =>
    expect(requests.at(-1)?.variables).toMatchObject({ capturePeriod: 'UNKNOWN', screenLanguage: 'ko' })
  );
  await act(async () => navigate(saved));
  await waitFor(() =>
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: '촬영 시점' }).value).toBe('LAST_YEAR')
  );
  expect(screen.getByRole<HTMLSelectElement>('combobox', { name: '화면 언어' }).value).toBe('ko');
  fireEvent.change(screen.getByRole('combobox', { name: '화면 언어' }), { target: { value: '' } });
  await waitFor(() => expect(new URLSearchParams(window.location.search).has('screenLanguage')).toBe(false));
});

it('keeps a shared language value that is not in the list selectable', async () => {
  mount('/?screenLanguage=en-US');
  await screen.findByText(EMPTY_RESULTS);
  const language = screen.getByRole<HTMLSelectElement>('combobox', { name: '화면 언어' });
  expect(language.value).toBe('en-us');
  expect([...language.options].map(option => option.value)).toEqual(['', 'ko', 'en', 'ja', 'zh', 'en-us']);
});

it('links only the suggested relaxed filter on a successful empty result', async () => {
  window.history.replaceState(
    null,
    '',
    '/?platform=ANDROID&screenType=CHECKOUT&element=BOTTOM_SHEET&capturePeriod=LAST_YEAR&screenLanguage=ko'
  );
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      () =>
        new Observable(observer => {
          observer.next({
            data: {
              visualScreenshots: {
                totalCount: 0,
                edges: [],
                pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
                relaxations: [{ filter: 'UI_ELEMENTS', totalCount: 3 }],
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
        <ScreenshotExplorer />
      </ApolloProvider>
    </RouteFixture>
  );
  const link = await screen.findByRole('link', { name: 'UI 요소 해제 · 3개 화면' });
  expect(link.getAttribute('href')).toBe(
    '/?platform=ANDROID&screenType=CHECKOUT&capturePeriod=LAST_YEAR&screenLanguage=ko'
  );
});

it('opens all screenshot results when removing the only active capture filter', async () => {
  window.history.replaceState(null, '', '/?capturePeriod=UNKNOWN');
  const operations: Array<string | undefined> = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          operations.push(operation.operationName);
          const filtered = operation.variables.capturePeriod === 'UNKNOWN';
          const edges = ['one', 'two', 'three', 'four'].map(id => ({
            cursor: id,
            node: {
              id,
              title: id,
              capturedOn: '2025-12-08',
              imageUrl: '/fixture.png',
              imageAlt: id,
              platform: 'ANDROID',
              screenType: 'CHECKOUT',
              product: { id: 'one-app', slug: 'one-app', name: 'One app', logoUrl: '', summary: '' },
            },
          }));
          observer.next({
            data: {
              visualScreenshots: {
                totalCount: filtered ? 0 : edges.length,
                edges: filtered ? [] : edges,
                pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
                relaxations: filtered ? [{ filter: 'CAPTURE_PERIOD', totalCount: edges.length }] : [],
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
        <ScreenshotExplorer />
      </ApolloProvider>
    </RouteFixture>
  );
  const link = await screen.findByRole<HTMLAnchorElement>('link', { name: '촬영 시점 해제 · 4개 화면' });
  expect(link.getAttribute('href')).toBe('/');
  // The route fixture supplies Next's search context. Chromium separately exercises the click.
  await act(async () => navigate(link.pathname + link.search));
  await screen.findByRole('link', { name: /^four$/ });
  expect(window.location.search).toBe('');
  expect(screen.getByText('총 4개의 화면')).toBeTruthy();
  expect(operations).toEqual(['VisualScreenshotsOnExplorer', 'VisualScreenshotsOnExplorer']);
});

it('asks to choose the language again when the server rejects a shared URL filter', async () => {
  window.history.replaceState(null, '', '/?screenLanguage=en-a');
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      () =>
        new Observable(observer => {
          observer.next({
            errors: [{ message: 'Invalid language tag', extensions: { code: 'product/invalid-args' } }],
          });
          observer.complete();
        })
    ),
  });
  clients.push(client);
  render(
    <RouteFixture>
      <ApolloProvider client={client}>
        <ScreenshotExplorer />
      </ApolloProvider>
    </RouteFixture>
  );
  expect((await screen.findByRole('alert')).textContent).toContain('화면 언어를 목록에서 다시 골라 주세요.');
  expect(screen.getByRole('combobox', { name: '화면 언어' }).getAttribute('aria-invalid')).toBe('true');
  expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
  expect(screen.queryByText(EMPTY_RESULTS)).toBeNull();
});

it.each([false, true])('preserves a requested capture filter during API rollout: %s', async active => {
  window.history.replaceState(null, '', active ? '/?platform=ANDROID&capturePeriod=LAST_YEAR' : '/?platform=ANDROID');
  const requests: string[][] = [];
  const transport = new ApolloLink(
    operation =>
      new Observable(observer => {
        const definition = operation.query.definitions.find(def => def.kind === 'OperationDefinition');
        const field = definition?.selectionSet.selections.find(
          selection => selection.kind === 'Field' && selection.name.value === 'visualScreenshots'
        );
        const args = field?.kind === 'Field' ? (field.arguments?.map(arg => arg.name.value) ?? []) : [];
        requests.push(args);
        if (args.includes('capturePeriod')) {
          observer.next({
            errors: [
              {
                message: 'Unknown argument "capturePeriod" on field "Query.visualScreenshots".',
                extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
              },
            ],
          });
        } else {
          observer.next({
            data: {
              visualScreenshots: {
                totalCount: 0,
                edges: [],
                pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
              },
            },
          });
        }
        observer.complete();
      })
  );
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: ApolloLink.from([screenshotSearchSchemaCompatibility, transport]),
  });
  clients.push(client);
  render(
    <RouteFixture>
      <ApolloProvider client={client}>
        <ScreenshotExplorer />
      </ApolloProvider>
    </RouteFixture>
  );
  if (active) {
    await screen.findByText('화면을 불러오지 못했어요.');
    expect(requests).toHaveLength(1);
  } else {
    await screen.findByText(EMPTY_RESULTS);
    expect(requests).toHaveLength(2);
    expect(requests[1]).toEqual([
      'query',
      'platform',
      'screenType',
      'uiElements',
      'productSlug',
      'displayableOnly',
      'first',
      'after',
    ]);
  }
});

it('keeps the selected UI term explanation when there are no matching screenshots', async () => {
  const requests = mount('/?platform=IOS');
  await screen.findByText('조건에 맞는 결과가 없어요.');
  const element = screen.getByRole('combobox', { name: 'UI 요소' });

  fireEvent.change(element, { target: { value: 'BOTTOM_SHEET' } });
  await screen.findByRole('heading', { name: '바텀시트' });
  expect(screen.getByText(/화면 아래쪽에 붙어/)).toBeTruthy();
  expect(screen.queryByText(/모달 방식으로도 열 수/)).toBeNull();
  await screen.findByText('조건에 맞는 결과가 없어요.');
  expect(requests.at(-1)?.variables).toEqual({ ...variables, platform: 'IOS', uiElements: ['BOTTOM_SHEET'] });

  for (const [value, label] of [
    ['MODAL', '모달'],
    ['STEPPER', '스테퍼'],
  ]) {
    fireEvent.change(element, { target: { value } });
    await screen.findByRole('heading', { name: label });
    expect(screen.queryByRole('heading', { name: '바텀시트' })).toBeNull();
    await waitFor(() => expect(requests.at(-1)?.variables.uiElements).toEqual([value]));
  }

  fireEvent.change(element, { target: { value: 'BUTTON' } });
  await waitFor(() => expect(requests.at(-1)?.variables.uiElements).toEqual(['BUTTON']));
  expect(screen.queryByRole('heading', { name: '스테퍼' })).toBeNull();
  expect(screen.queryByRole('heading', { name: '버튼' })).toBeNull();
});

it('actual route q changes synchronize the draft, including returning to the catalog', async () => {
  mount('/?q=기존검색');
  await screen.findByText(EMPTY_RESULTS);
  fireEvent.change(input(), { target: { value: '아직 미제출' } });
  for (const [route, expected] of [
    ['/?q=뒤로검색', '뒤로검색'],
    ['/?q=앞으로검색&platform=WEB', '앞으로검색'],
    ['/', ''],
  ]) {
    act(() => {
      window.history.replaceState(null, '', route);
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await waitFor(() => expect(input().value).toBe(expected));
  }
});

it.each(['/', '/?platform=IOS'])('explicit reset clears the draft at %s', async route => {
  mount(route);
  await screen.findByText(EMPTY_RESULTS);
  fireEvent.change(input(), { target: { value: '지울 초안' } });
  fireEvent.click(screen.getByRole('button', { name: '검색·필터 초기화' }));
  expect(input().value).toBe('');
  expect(window.location.pathname + window.location.search).toBe('/');
});

it('keeps the reset button when no filter has a public screen to narrow to', async () => {
  filterCounts.current = Object.assign(new Map<string, number>(), { get: () => 0 });
  mount('/?q=지도');
  await screen.findByText(EMPTY_RESULTS);
  expect(screen.queryByRole('group', { name: '플랫폼' })).toBeNull();
  expect(screen.queryByRole('combobox', { name: '화면 유형' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '초기화' }));
  expect(input().value).toBe('');
  expect(window.location.pathname + window.location.search).toBe('/');
});

it('suggests only services that have screenshots and still submits a query none of them match', async () => {
  const requests = mount('/', 'screenshots', undefined, undefined, [
    { id: 'with-screens', name: '화면 있는 서비스', slug: 'with-screens' },
  ]);
  await screen.findByText(EMPTY_RESULTS);
  const search = screen.getByLabelText<HTMLInputElement>('화면 검색');
  fireEvent.change(search, { target: { value: '서비스' } });
  expect(await screen.findByRole('option', { name: '화면 있는 서비스' })).toBeTruthy();
  fireEvent.change(search, { target: { value: 'slack' } });
  await waitFor(() =>
    expect(requests.at(-1)).toEqual({
      operation: 'VisualAppSuggestionsOnAppExplorer',
      variables: { query: 'slack', first: 8 },
    })
  );
  expect(screen.queryByRole('listbox')).toBeNull();
  await act(async () => fireEvent.submit(search.form!));
  expect(new URLSearchParams(window.location.search).get('q')).toBe('slack');
});

it.each(['/', '/?platform=IOS'])('service suggestion selection clears the draft at %s', async route => {
  const requests = mount(route);
  await screen.findByText(EMPTY_RESULTS);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  fireEvent.change(input(), { target: { value: '합성' } });
  await act(() => vi.advanceTimersByTimeAsync(300));
  vi.useRealTimers();
  const suggestion = await screen.findByRole('option', { name: '합성 서비스' });
  fireEvent.mouseDown(suggestion);
  await waitFor(() =>
    expect(requests.at(-1)?.variables).toEqual({
      ...variables,
      platform: route === '/' ? null : 'IOS',
      productSlug: 'synthetic-service',
    })
  );
  expect(input().value).toBe('');
  expect(new URLSearchParams(window.location.search).has('q')).toBe(false);
  expect(new URLSearchParams(window.location.search).get('product')).toBe('synthetic-service');
});

it('the flow list applies the typed words with a filter, on submit, and clears them on reset', async () => {
  const requests = mount('/flows?q=기존플로우', 'flows');
  await screen.findByText(EMPTY_RESULTS);
  const flowInput = screen.getByRole<HTMLInputElement>('combobox', { name: '플로우 검색' });
  expect(flowInput.value).toBe('기존플로우');
  fireEvent.change(flowInput, { target: { value: '결제 플로우' } });
  chooseFilter('플랫폼', 'WEB');
  await waitFor(() => expect(requests.at(-1)?.variables).toMatchObject({ query: '결제 플로우', platform: 'WEB' }));
  expect(flowInput.value).toBe('결제 플로우');
  expect(new URLSearchParams(window.location.search).get('q')).toBe('결제 플로우');
  fireEvent.change(flowInput, { target: { value: '가입 플로우' } });
  expect(new URLSearchParams(window.location.search).get('q')).toBe('결제 플로우');
  fireEvent.submit(screen.getByRole('search'));
  await waitFor(() => expect(requests.at(-1)?.variables).toMatchObject({ query: '가입 플로우', platform: 'WEB' }));
  fireEvent.click(screen.getByRole('button', { name: '검색·필터 초기화' }));
  expect(flowInput.value).toBe('');
  expect(window.location.pathname + window.location.search).toBe('/flows');
});

const searchConsumers = [
  {
    consumer: 'screenshots',
    path: '/',
    label: '화면 검색',
    filters: '&platform=IOS&screenType=SIGN_IN&element=BUTTON&product=fixture-app',
    operation: 'VisualScreenshotsOnExplorer',
    expected: { platform: 'IOS', screenType: 'SIGN_IN', uiElements: ['BUTTON'], productSlug: 'fixture-app' },
  },
  {
    consumer: 'flows',
    path: '/flows',
    label: '플로우 검색',
    filters: '&platform=WEB&flowType=ONBOARDING&product=fixture-app',
    operation: 'VisualFlowsOnExplorer',
    expected: { platform: 'WEB', flowType: 'ONBOARDING', productSlug: 'fixture-app' },
  },
  {
    consumer: 'apps',
    path: '/apps',
    label: '앱 검색',
    filters: '&product=fixture-app',
    operation: 'VisualAppsOnCatalog',
    expected: { productSlug: 'fixture-app' },
  },
] as const;

const suggestionConsumers = [...searchConsumers, { ...searchConsumers[0], path: '/?platform=IOS' }];

function clickSearchInput(input: HTMLInputElement) {
  act(() => {
    fireEvent.mouseDown(input);
    input.focus();
    fireEvent.mouseUp(input);
    fireEvent.click(input);
  });
}

it.each(suggestionConsumers)(
  '$consumer at $path: input clicks preserve debounce, results and refocus search',
  async ({ consumer, path, label }) => {
    const requests = mount(path, consumer, <button type="button">외부 영역</button>);
    await screen.findByText(EMPTY_RESULTS);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const search = screen.getByLabelText<HTMLInputElement>(label);
    clickSearchInput(search);
    fireEvent.change(search, { target: { value: '합성' } });
    await act(() => vi.advanceTimersByTimeAsync(150));
    clickSearchInput(search);
    expect(screen.getByText('검색 중…', { selector: '[role=status]' })).toBeTruthy();
    expect(search.getAttribute('aria-expanded')).toBe('false');
    expect(search.hasAttribute('aria-controls')).toBe(false);
    await act(() => vi.advanceTimersByTimeAsync(150));
    expect(screen.getByRole('option', { name: '합성 서비스' })).toBeTruthy();
    expect(search.getAttribute('aria-expanded')).toBe('true');
    expect(search.getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id);
    const operation = 'VisualAppSuggestionsOnAppExplorer';
    const searches = () => requests.filter(request => request.operation === operation);
    expect(searches()).toHaveLength(1);
    clickSearchInput(search);
    expect(screen.getByRole('option', { name: '합성 서비스' })).toBeTruthy();
    expect(searches()).toHaveLength(1);

    fireEvent.keyDown(search, { key: 'ArrowDown' });
    expect(search.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: '합성 서비스' }).id);
    const outside = screen.getByRole('button', { name: '외부 영역' });
    act(() => outside.focus());
    expect(document.activeElement).toBe(outside);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('combobox', { name: label })).toBe(search);
    expect(search.getAttribute('aria-expanded')).toBe('false');
    expect(search.hasAttribute('aria-controls')).toBe(false);
    expect(search.hasAttribute('aria-activedescendant')).toBe(false);
    clickSearchInput(search);
    expect(screen.getByText('검색 중…', { selector: '[role=status]' })).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(screen.getByRole('option', { name: '합성 서비스' })).toBeTruthy();
    expect(search.hasAttribute('aria-activedescendant')).toBe(false);
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(search.value).toBe('합성');
  }
);

it.each(suggestionConsumers)(
  '$consumer at $path: refocusing starts a new suggestion request before the old one responds',
  async ({ consumer, path, label }) => {
    const pending: Array<() => void> = [];
    mount(path, consumer, <button type="button">외부 영역</button>, pending);
    await screen.findByText(EMPTY_RESULTS);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const search = screen.getByLabelText<HTMLInputElement>(label);
    act(() => search.focus());
    fireEvent.change(search, { target: { value: '합성' } });
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(pending).toHaveLength(1);
    expect(screen.getByText('검색 중…', { selector: '[role=status]' })).toBeTruthy();

    const outside = screen.getByRole('button', { name: '외부 영역' });
    act(() => outside.focus());
    expect(document.activeElement).toBe(outside);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.queryByText('검색 중…')).toBeNull();
    expect(search.getAttribute('aria-expanded')).toBe('false');
    expect(search.value).toBe('합성');

    act(() => search.focus());
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(pending).toHaveLength(2);
    await act(async () => pending[0]());
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByText('검색 중…', { selector: '[role=status]' })).toBeTruthy();
    await act(async () => pending[1]());
    expect(screen.getByRole('option', { name: '합성 서비스' })).toBeTruthy();
  }
);

it.each(suggestionConsumers)(
  '$consumer at $path: input clicks keep an in-flight response and selecting navigates once',
  async ({ consumer, path, label }) => {
    const pending: Array<() => void> = [];
    mount(path, consumer, undefined, pending);
    await screen.findByText(EMPTY_RESULTS);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const search = screen.getByLabelText<HTMLInputElement>(label);
    clickSearchInput(search);
    fireEvent.change(search, { target: { value: '합성' } });
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(pending).toHaveLength(1);
    clickSearchInput(search);
    await act(async () => pending[0]());
    const option = screen.getByRole('option', { name: '합성 서비스' });
    const push = vi.spyOn(window.history, 'pushState');
    await act(async () => {
      fireEvent.mouseDown(option);
      fireEvent.mouseUp(option);
      fireEvent.click(option);
    });
    expect(push).toHaveBeenCalledTimes(1);
    if (consumer === 'apps') {
      expect(window.location.pathname).toBe('/apps');
      expect(new URLSearchParams(window.location.search).get('product')).toBe('synthetic-service');
      expect(new URLSearchParams(window.location.search).has('q')).toBe(false);
    } else {
      expect(new URLSearchParams(window.location.search).get('product')).toBe('synthetic-service');
      expect(screen.getByLabelText<HTMLInputElement>(label).value).toBe('');
    }
    expect(screen.queryByRole('listbox')).toBeNull();
  }
);

it.each(searchConsumers)(
  '$consumer: a direct overlong URL makes no list request and recovers at 100 characters',
  async ({ consumer, path, label, filters, operation, expected }) => {
    const overlong = '가'.repeat(101);
    const valid = '나'.repeat(100);
    const requests = mount(`${path}?q=${overlong}${filters}&after=old-cursor`, consumer);
    await screen.findByText('검색어는 100자 이하로 입력해 주세요.');
    // Drain the actual hook effects; invalid input must not be replaced by an unfiltered request.
    await act(async () => {});
    expect(requests).toEqual([]);
    expect(screen.queryByText(EMPTY_RESULTS)).toBeNull();
    expect(screen.queryByText(/검색 결과 0개/)).toBeNull();
    expect(screen.queryByRole('navigation', { name: '결과 페이지' })).toBeNull();
    const search = screen.getByLabelText<HTMLInputElement>(label);
    expect(search.value).toBe(overlong);
    fireEvent.change(search, { target: { value: `  ${valid}  ` } });
    fireEvent.submit(screen.getByRole('search'));
    await screen.findByText(EMPTY_RESULTS);
    expect(requests).toEqual([
      {
        operation,
        variables: expect.objectContaining({
          ...expected,
          ...(consumer === 'apps' ? { productSlug: null } : {}),
          query: valid,
          first: consumer === 'screenshots' ? 25 : 24,
          after: null,
        }),
      },
    ]);
    expect(new URLSearchParams(window.location.search).get('q')?.trim()).toBe(valid);
    expect(new URLSearchParams(window.location.search).has('after')).toBe(false);
  }
);

it.each(searchConsumers)(
  '$consumer: submitting 101 characters never issues a list request or shows prior success',
  async ({ consumer, path, label, filters, operation }) => {
    const requests = mount(`${path}?q=기존검색${filters}`, consumer);
    await screen.findByText(EMPTY_RESULTS);
    expect(requests.filter(request => request.operation === operation)).toHaveLength(1);
    requests.splice(0);
    fireEvent.change(screen.getByLabelText(label), { target: { value: '다'.repeat(101) } });
    fireEvent.submit(screen.getByRole('search'));
    await screen.findByText('검색어는 100자 이하로 입력해 주세요.');
    await act(async () => {});
    expect(requests).toEqual([]);
    expect(screen.queryByText(EMPTY_RESULTS)).toBeNull();
    expect(screen.queryByText(/검색 결과 0개/)).toBeNull();
  }
);

function RequestControls({ retry, onLoadMore }: { retry: () => void; onLoadMore?: () => void }) {
  return (
    <>
      <button onClick={retry}>fixture retry</button>
      <button onClick={onLoadMore}>fixture load more</button>
    </>
  );
}
function AppRequestControls() {
  return <RequestControls {...useAppExplorer()} />;
}
function ScreenshotRequestControls() {
  return <RequestControls {...useScreenshotExplorer()} />;
}
function FlowRequestControls() {
  return <RequestControls {...useFlowExplorer()} />;
}

it.each(searchConsumers)('$consumer: retry and pagination cannot run a rejected query', async ({ consumer, path }) => {
  const controls =
    consumer === 'apps' ? (
      <AppRequestControls />
    ) : consumer === 'flows' ? (
      <FlowRequestControls />
    ) : (
      <ScreenshotRequestControls />
    );
  const requests = mount(`${path}?q=${'가'.repeat(101)}`, consumer, controls);
  await screen.findByText('검색어는 100자 이하로 입력해 주세요.');
  fireEvent.click(screen.getByRole('button', { name: 'fixture retry' }));
  fireEvent.click(screen.getByRole('button', { name: 'fixture load more' }));
  await act(async () => {});
  expect(requests).toEqual([]);
});

it('앱 자동완성에서 화면이 있는 동명 상품을 선택하고 새로고침·직접 검색·초기화에서 첫 페이지를 사용한다', async () => {
  const apps = [
    { id: 'catalog-7', name: '합성 서비스', slug: 'catalog-service' },
    { id: 'other-8', name: '합성 서비스 Lite', slug: 'another-service' },
    { id: 'extended-9', name: '합성 서비스 Plus', slug: 'extended-service' },
  ];
  const requests = mount('/apps?q=이전검색&after=old-cursor', 'apps', undefined, undefined, apps);
  await screen.findByText('이 페이지에는 결과가 없어요.');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const search = screen.getByLabelText<HTMLInputElement>('앱 검색');
  fireEvent.change(search, { target: { value: '합성' } });
  await act(() => vi.advanceTimersByTimeAsync(300));
  await act(async () => fireEvent.mouseDown(screen.getByRole('option', { name: '합성 서비스' })));
  vi.useRealTimers();
  expect(window.location.search).toBe('?product=catalog-service');
  expect(requests.find(request => request.operation === 'VisualAppSuggestionsOnAppExplorer')?.variables).toEqual({
    first: 8,
    query: '합성',
  });
  await screen.findByRole('link', { name: /합성 서비스\s*화면\s*1\s*개/ });
  expect(screen.getAllByRole('link', { name: /화면\s*1\s*개/ }).map(link => link.getAttribute('href'))).toEqual([
    '/apps/catalog-service',
  ]);
  expect(requests.at(-1)).toEqual({
    operation: 'VisualAppsOnCatalog',
    variables: { first: 24, after: null, query: null, productSlug: 'catalog-service' },
  });

  // Remount the real route/provider/hook from the selected URL, without prior local state.
  const selectedUrl = `/apps${window.location.search}`;
  cleanup();
  const restored = mount(selectedUrl, 'apps', undefined, undefined, apps);
  await screen.findByRole('link', { name: /합성 서비스\s*화면\s*1\s*개/ });
  expect(restored).toEqual([
    {
      operation: 'VisualAppsOnCatalog',
      variables: { first: 24, after: null, query: null, productSlug: 'catalog-service' },
    },
  ]);

  await act(async () => navigate(`${selectedUrl}&after=selected-cursor`));
  fireEvent.change(screen.getByLabelText('앱 검색'), { target: { value: '  합성 서비스  ' } });
  fireEvent.submit(screen.getByRole('search'));
  await waitFor(() => expect(screen.getAllByRole('link', { name: /화면\s*1\s*개/ })).toHaveLength(3));
  expect(window.location.search).toBe('?q=%ED%95%A9%EC%84%B1+%EC%84%9C%EB%B9%84%EC%8A%A4');
  expect(restored.at(-1)).toEqual({
    operation: 'VisualAppsOnCatalog',
    variables: { first: 24, after: null, query: '합성 서비스', productSlug: null },
  });

  await act(async () => navigate(`${selectedUrl}&after=selected-cursor`));
  fireEvent.click(screen.getByRole('button', { name: '초기화' }));
  await waitFor(() => expect(screen.getAllByRole('link', { name: /화면\s*1\s*개/ })).toHaveLength(3));
  expect(window.location.search).toBe('');
  expect(screen.getByLabelText<HTMLInputElement>('앱 검색').value).toBe('');
  expect(restored.at(-1)).toEqual({
    operation: 'VisualAppsOnCatalog',
    variables: { first: 24, after: null, query: null, productSlug: null },
  });
});

it.each([
  {
    code: 'GRAPHQL_VALIDATION_FAILED',
    message: 'Cannot query field "visualAppSuggestions" on type "Query".',
    useCatalog: true,
  },
  {
    code: 'INTERNAL_SERVER_ERROR',
    message: 'Internal server error',
    useCatalog: false,
  },
])('앱 제안 API가 $code를 반환하면 구버전 스키마에서만 카탈로그를 사용한다', async ({ code, message, useCatalog }) => {
  const requests = mount(
    '/apps',
    'apps',
    undefined,
    undefined,
    [{ id: 'catalog-only', name: '합성 앱', slug: 'catalog-only' }],
    { message, extensions: { code } }
  );
  await screen.findByRole('link', { name: /합성 앱\s*화면 \d+개/ });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  fireEvent.change(screen.getByLabelText('앱 검색'), {
    target: { value: '합성' },
  });
  await act(() => vi.advanceTimersByTimeAsync(300));
  vi.useRealTimers();

  const fallback = requests.filter(
    request => request.operation === 'VisualAppsOnCatalog' && request.variables.first === 8
  );
  if (useCatalog) {
    expect(screen.getByRole('option', { name: '합성 앱' })).toBeTruthy();
    expect(fallback).toEqual([
      {
        operation: 'VisualAppsOnCatalog',
        variables: { first: 8, query: '합성' },
      },
    ]);
  } else {
    expect(screen.queryByRole('option')).toBeNull();
    expect(fallback).toEqual([]);
    expect(log).toHaveBeenCalled();
  }
});

const screenshotResultIds = Array.from({ length: 26 }, (_, index) => `pay-${index + 1}`);

function resultClient(readIds = () => screenshotResultIds, requests: Array<Record<string, unknown>> = []) {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(operation => {
      expect(operation.variables).toMatchObject({ query: '결제', platform: 'IOS', first: 25 });
      return new Observable(observer => {
        const { after, before, first } = operation.variables;
        requests.push({ after, before });
        const ids = readIds();
        const position = (id: string) => {
          const [kind, order] = id.split('-');
          return Number(order) / (kind === 'between' ? 10 : 1);
        };
        const following = after ? ids.filter(id => position(id) > position(String(after))) : ids;
        const selected =
          operation.operationName === 'VisualScreenshotsBeforeOnDetail'
            ? ids.filter(id => position(id) < position(String(before))).slice(-Number(first))
            : following.slice(0, Number(first));
        observer.next({
          data: {
            visualScreenshots: {
              totalCount: ids.length,
              pageInfo: {
                endCursor: selected.at(-1),
                startCursor: selected[0],
                hasNextPage: selected.length < following.length,
                hasPreviousPage: Boolean(after),
              },
              edges: selected.map(id => ({
                cursor: id,
                node: {
                  __typename: 'ProductScreenshot',
                  id,
                  title: `결제 화면 ${id}`,
                  imageUrl: '/fixture.svg',
                  imageAlt: id,
                  platform: 'IOS',
                  screenType: 'CHECKOUT',
                  product: { id: `app-${id}`, name: `앱 ${id}`, slug: `app-${id}`, logoUrl: '', summary: '' },
                },
              })),
            },
          },
        });
        observer.complete();
      });
    }),
  });
  clients.push(client);
  return client;
}

const filteredScreenshots = '/?q=%EA%B2%B0%EC%A0%9C&platform=IOS';

function ScreenshotResultRoute() {
  const pathname = useSyncExternalStore(subscribe, () => window.location.pathname);
  const [, id] = /^\/screenshots\/([^?]+)/.exec(pathname) ?? [];
  return id ? (
    <ScreenshotStage key={id} id={id} previousScreenshot={null} nextScreenshot={null} image={null} aside={null} />
  ) : (
    <ScreenshotExplorer />
  );
}

function mountScreenshotResults(client: ApolloClient, origin = filteredScreenshots) {
  window.sessionStorage.clear();
  window.history.replaceState(null, '', origin);
  render(
    <RouteFixture>
      <ApolloProvider client={client}>
        <ScreenshotResultRoute />
      </ApolloProvider>
    </RouteFixture>
  );
  return async (href: string) => {
    await act(async () => navigate(href));
  };
}

function resultLink(name: string) {
  return screen.findByRole<HTMLAnchorElement>('link', { name });
}

it('서로 다른 앱의 검색 결과를 목록 순서대로 양방향 이동하고 돌아온 페이지의 카드에 초점을 맞춘다', async () => {
  const go = mountScreenshotResults(resultClient());
  fireEvent.click(await resultLink('결제 화면 pay-2'));
  expect(window.location.pathname).toBe('/screenshots/pay-2');
  expect(window.location.search).toMatch(/^\?results=[0-9a-f-]{36}$/);
  expect((await resultLink('목록의 다음 화면')).pathname).toBe('/screenshots/pay-3');

  await go(filteredScreenshots);
  fireEvent.click(await resultLink('결제 화면 pay-24'));
  expect((await resultLink('목록의 이전 화면')).pathname).toBe('/screenshots/pay-23');
  const nextPage = await resultLink('목록의 다음 화면');
  expect(nextPage.pathname).toBe('/screenshots/pay-25');
  fireEvent.click(nextPage);

  expect((await resultLink('목록의 이전 화면')).pathname).toBe('/screenshots/pay-24');
  const last = await resultLink('목록의 다음 화면');
  expect(last.pathname).toBe('/screenshots/pay-26');
  fireEvent.click(last);
  expect((await resultLink('목록의 이전 화면')).pathname).toBe('/screenshots/pay-25');
  expect(screen.queryByRole('link', { name: '목록의 다음 화면' })).toBeNull();

  const back = await resultLink('목록으로 돌아가기');
  expect(Object.fromEntries(new URL(back.href).searchParams)).toMatchObject({
    q: '결제',
    platform: 'IOS',
    after: 'pay-24',
    focus: 'pay-26',
  });
  const scrollIntoView = vi.fn();
  const originalScrollIntoView = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView });
  try {
    await go(back.getAttribute('href')!);
    const restored = await resultLink('결제 화면 pay-26');
    await waitFor(() => expect(document.activeElement).toBe(restored));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
  } finally {
    if (originalScrollIntoView) {
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScrollIntoView);
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    }
  }
});

it('페이지 끝과 겹치지 않는 공유 커서도 바로 앞의 화면을 한 번만 역방향으로 조회한다', async () => {
  const requests: Array<Record<string, unknown>> = [];
  mountScreenshotResults(resultClient(undefined, requests), `${filteredScreenshots}&after=pay-2`);
  fireEvent.click(await resultLink('결제 화면 pay-3'));
  const previous = await resultLink('목록의 이전 화면');
  expect(previous.pathname).toBe('/screenshots/pay-2');
  expect(requests.filter(request => request.before)).toEqual([{ before: 'pay-3' }]);
  fireEvent.click(previous);
  expect((await resultLink('목록의 다음 화면')).pathname).toBe('/screenshots/pay-3');
});

it('결과 수와 현재 페이지가 그대로여도 다음 페이지 첫 화면이 바뀌면 이전 순서를 표시하지 않는다', async () => {
  let keys = screenshotResultIds;
  const go = mountScreenshotResults(resultClient(() => keys));
  const detail = await resultLink('결제 화면 pay-24');
  keys = [...screenshotResultIds.slice(0, 24), 'new-25', 'pay-26'];
  fireEvent.click(detail);
  const navigation = await screen.findByRole('navigation', { name: '목록 탐색' });
  await waitFor(() => expect(navigation.getAttribute('aria-busy')).toBe('false'));
  expect(screen.queryByRole('link', { name: '목록의 이전 화면' })).toBeNull();
  expect(screen.queryByRole('link', { name: '목록의 다음 화면' })).toBeNull();
  expect(await resultLink('목록으로 돌아가기')).toBeTruthy();

  await go('/screenshots/pay-24');
  expect(screen.queryByRole('navigation', { name: '목록 탐색' })).toBeNull();
});

it('페이지 경계를 건너는 동안 이미 확인한 페이지가 바뀌면 이전 링크로 새 순서를 받아들이지 않는다', async () => {
  let keys = screenshotResultIds;
  const go = mountScreenshotResults(resultClient(() => keys));
  fireEvent.click(await resultLink('결제 화면 pay-24'));
  const nextPage = await resultLink('목록의 다음 화면');
  expect((await resultLink('목록의 이전 화면')).pathname).toBe('/screenshots/pay-23');
  const originalDetail = window.location.pathname + window.location.search;

  keys = [...screenshotResultIds.slice(0, 22), 'new-23', ...screenshotResultIds.slice(23)];
  fireEvent.click(nextPage);
  expect((await resultLink('목록의 다음 화면')).pathname).toBe('/screenshots/pay-26');
  expect(screen.queryByRole('link', { name: '목록의 이전 화면' })).toBeNull();

  await go(originalDetail);
  const navigation = await screen.findByRole('navigation', { name: '목록 탐색' });
  await waitFor(() => expect(navigation.getAttribute('aria-busy')).toBe('false'));
  expect(screen.queryByRole('link', { name: '목록의 이전 화면' })).toBeNull();
  expect(await resultLink('목록으로 돌아가기')).toBeTruthy();
});

it('목록 2페이지에서 연 화면도 페이지 경계를 넘어 검색 결과 순서를 잇고, 결과 목록의 페이지 위치를 지킨다', async () => {
  mountScreenshotResults(resultClient(), `${filteredScreenshots}&trail=&after=pay-24`);
  fireEvent.click(await resultLink('결제 화면 pay-25'));
  const previous = await resultLink('목록의 이전 화면');
  expect(previous.pathname).toBe('/screenshots/pay-24');
  const back = await resultLink('목록으로 돌아가기');
  expect(new URL(back.href).searchParams.getAll('trail')).toEqual(['']);
  expect(new URL(back.href).searchParams.get('after')).toBe('pay-24');
  expect(screen.getByText('25 / 26')).toBeTruthy();

  fireEvent.click(previous);
  expect(window.location.pathname).toBe('/screenshots/pay-24');
  expect((await resultLink('목록의 다음 화면')).pathname).toBe('/screenshots/pay-25');
  expect(screen.getByText('24 / 26')).toBeTruthy();
  const firstPageBack = new URL((await resultLink('목록으로 돌아가기')).href).searchParams;
  expect(firstPageBack.has('trail')).toBe(false);
  expect(firstPageBack.has('after')).toBe(false);
});

it('아주 깊은 페이지에서 연 화면도 지난 페이지 커서를 덜어 검색 결과 순서를 잇는다', async () => {
  const longCursor = (index: number) => `${index}-${'c'.repeat(180)}`;
  const deepTrail = ['', ...Array.from({ length: 24 }, (_, index) => longCursor(index))]
    .map(cursor => `trail=${cursor}`)
    .join('&');
  mountScreenshotResults(resultClient(), `${filteredScreenshots}&${deepTrail}&after=pay-24`);
  fireEvent.click(await resultLink('결제 화면 pay-25'));
  expect((await resultLink('목록의 이전 화면')).pathname).toBe('/screenshots/pay-24');
  const back = new URL((await resultLink('목록으로 돌아가기')).href).searchParams;
  expect(back.get('after')).toBe('pay-24');
  expect(back.has('trail')).toBe(false);
});

it('페이지 커서가 달라져도 이전에 본 카드의 원래 페이지를 확인한다', async () => {
  const initial = Array.from({ length: 50 }, (_, index) => `pay-${index + 1}`);
  let keys = initial;
  mountScreenshotResults(resultClient(() => keys));
  fireEvent.click(await resultLink('결제 화면 pay-24'));
  const nextPage = await resultLink('목록의 다음 화면');
  expect((await resultLink('목록의 이전 화면')).pathname).toBe('/screenshots/pay-23');

  // Insert ahead of pay-24 and retire an unseen result. The count and second page stay the same.
  keys = [...initial.slice(0, 23), 'between-235', ...initial.slice(23, -1)];
  fireEvent.click(nextPage);
  expect((await resultLink('목록의 다음 화면')).pathname).toBe('/screenshots/pay-26');
  expect(screen.queryByRole('link', { name: '목록의 이전 화면' })).toBeNull();
});

function ScreenshotStageRoute() {
  const pathname = useSyncExternalStore(subscribe, () => window.location.pathname);
  const [, id] = /^\/screenshots\/([^?]+)/.exec(pathname) ?? [];
  if (!id) return <ScreenshotExplorer />;
  return (
    <ScreenshotStage
      key={id}
      id={id}
      previousScreenshot={{ id: 'same-app-previous', title: '같은 앱 이전' }}
      nextScreenshot={{ id: 'same-app-next', title: '같은 앱 다음' }}
      image={<p>{id} 이미지</p>}
      aside={null}
    />
  );
}

it('검색 결과에서 연 화면은 옆 화살표와 방향키도 검색 결과 순서로 넘기고, 그렇지 않으면 같은 앱 순서로 넘긴다', async () => {
  window.sessionStorage.clear();
  window.history.replaceState(null, '', filteredScreenshots);
  render(
    <RouteFixture>
      <ApolloProvider client={resultClient()}>
        <ScreenshotStageRoute />
      </ApolloProvider>
    </RouteFixture>
  );

  fireEvent.click(await resultLink('결제 화면 pay-2'));
  expect((await resultLink('목록의 다음 화면')).pathname).toBe('/screenshots/pay-3');
  expect((await resultLink('목록의 이전 화면')).pathname).toBe('/screenshots/pay-1');
  expect(screen.queryByRole('link', { name: /같은 앱/ })).toBeNull();
  const bar = screen.getByRole('navigation', { name: '목록 탐색' });
  expect(
    within(bar)
      .getAllByRole('link')
      .map(link => link.textContent)
  ).toEqual(['목록으로 돌아가기']);
  expect(within(bar).getByText('2 / 26')).toBeTruthy();

  await act(async () => {
    fireEvent.keyDown(window, { key: 'ArrowRight' });
  });
  expect(window.location.pathname).toBe('/screenshots/pay-3');
  expect(window.location.search).toMatch(/^\?results=[0-9a-f-]{36}$/);
  expect((await resultLink('목록의 다음 화면')).pathname).toBe('/screenshots/pay-4');

  await act(async () => navigate('/screenshots/pay-3'));
  expect(screen.getByRole('link', { name: '다음 화면: 같은 앱 다음' }).getAttribute('href')).toBe(
    '/screenshots/same-app-next'
  );
  expect(screen.queryByRole('navigation', { name: '목록 탐색' })).toBeNull();
});
