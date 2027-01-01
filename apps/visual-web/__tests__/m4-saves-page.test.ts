// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client/core';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { MyVisualSavedFlowsDocument, MyVisualSavedScreenshotsDocument } from '@darun/provider-graphql';
import { ToastProvider } from '@darun/ui';
import { act, createElement, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Collections } from '../features/collections/Collections';
import * as store from '../features/collections/collectionStore';
import { ProductSearchSuggest } from '../features/product-search/ProductSearchSuggest';
import { useProductSearchSuggest } from '../features/product-search/useProductSearchSuggest';
import { SavesExplorer } from '../features/saves/SavesExplorer';
import { useSavesPage } from '../features/saves/useSavesPage';
import { useVisualSaveButton } from '../features/saves/useVisualSaveButton';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
import { RECORD_KEY } from './fixtures/collectionPersistence';

vi.mock('../features/collections/collectionPersistence', () => import('./fixtures/collectionPersistence'));

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  search: vi.fn(),
  mutate: vi.fn(),
  observers: new Set<(user: { id: string } | null) => void>(),
  authErrors: new Set<() => void>(),
  params: new URLSearchParams(),
  routerListeners: new Set<() => void>(),
}));
vi.mock('@apollo/client/react', () => ({
  useApolloClient: () => activeClient,
  useLazyQuery: () => [mocks.search],
  useQuery: () => ({}),
}));
const client = { query: mocks.query, mutate: mocks.mutate };
let activeClient: ApolloClient | typeof client = client;
const authService = {
  signOut: vi.fn<() => Promise<void>>(),
  signInWithGoogle: vi.fn<() => Promise<string>>(),
  onIdTokenChanged: (callback: (user: { id: string } | null) => void, onError?: () => void) => {
    mocks.observers.add(callback);
    if (onError) mocks.authErrors.add(onError);
    return () => {
      mocks.observers.delete(callback);
      if (onError) mocks.authErrors.delete(onError);
    };
  },
};
vi.mock('@darun/provider-auth/client', () => ({
  useAuthService: () => authService,
  useAuthState: () => ({ isError: false, isLoading: false }),
}));
vi.mock('@darun/utils-router', () => ({
  useSearchParams: () => useSyncExternalStore(subscribeRouter, readParams, readParams),
  useNavigate: () => navigate,
  Link: ({ children, ...props }: Record<string, unknown>) => createElement('a', props, children as never),
}));
const readParams = () => mocks.params;
const subscribeRouter = (listener: () => void) => {
  mocks.routerListeners.add(listener);
  return () => {
    mocks.routerListeners.delete(listener);
  };
};
const navigate = (url: string) => {
  mocks.params = new URLSearchParams(url.split('?')[1] ?? '');
  mocks.routerListeners.forEach(listener => listener());
};
let root: Root | undefined;
let host: HTMLDivElement;
async function mount<T>(hook: () => T) {
  let value: T;
  function Probe() {
    value = hook();
    return null;
  }
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(createElement(Probe));
  });
  return () => value!;
}
async function signIn(id: string | null, email = id ? `${id}@example.test` : '') {
  const user = id ? { id, email, isAdmin: false } : null;
  await act(async () => {
    mocks.observers.forEach(callback => callback(user));
  });
}
function deferred<T>() {
  return Promise.withResolvers<T>();
}
function connection(kind: 'screenshots' | 'flows', hasNextPage = false, totalCount = 0) {
  return {
    data: {
      [kind === 'screenshots' ? 'myVisualSavedScreenshots' : 'myVisualSavedFlows']: {
        edges: [],
        totalCount,
        pageInfo: {
          hasNextPage,
          endCursor: hasNextPage ? `${kind}-boundary` : null,
        },
      },
    },
  };
}
beforeEach(async () => {
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request: async (_name: string, write: () => unknown) => write() },
  });
  await act(async () => window.dispatchEvent(new StorageEvent('storage')));
});

afterEach(async () => {
  Reflect.deleteProperty(navigator, 'locks');
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  localStorage.clear();
  mocks.params = new URLSearchParams();
  mocks.observers.clear();
  mocks.authErrors.clear();
  mocks.routerListeners.clear();
  activeClient = client;
  authService.signOut.mockReset();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('saved list tabs', () => {
  it('keeps the tab and panel connected through sign-in, loading, failure and retry', async () => {
    const screens = deferred<ReturnType<typeof connection>>();
    const flows = deferred<ReturnType<typeof connection>>();
    const retriedFlows = deferred<ReturnType<typeof connection>>();
    mocks.query
      .mockReturnValueOnce(screens.promise)
      .mockReturnValueOnce(flows.promise)
      .mockReturnValueOnce(retriedFlows.promise);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(SavesExplorer)));
    let [screenTab, flowTab] = host.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    let screenPanel = document.getElementById(screenTab.getAttribute('aria-controls') ?? '');
    let flowPanel = document.getElementById(flowTab.getAttribute('aria-controls') ?? '');
    expect(screenTab.tabIndex).toBe(0);
    expect(flowTab.tabIndex).toBe(-1);
    expect(screenPanel?.getAttribute('role')).toBe('tabpanel');
    expect(screenPanel?.getAttribute('aria-labelledby')).toBe(screenTab.id);
    expect(flowPanel?.getAttribute('aria-labelledby')).toBe(flowTab.id);
    expect(flowPanel?.hidden).toBe(true);

    await signIn(null);
    expect(host.querySelector('[role="tab"]')).toBeNull();
    expect(host.textContent).toContain('로그인하면 저장한 화면을 어느 기기에서든 볼 수 있어요.');
    expect(host.textContent).toContain('Google로 로그인');
    await signIn('A');
    [screenTab, flowTab] = host.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    screenPanel = document.getElementById(screenTab.getAttribute('aria-controls') ?? '');
    flowPanel = document.getElementById(flowTab.getAttribute('aria-controls') ?? '');
    expect(screenPanel?.textContent).toContain('불러오는 중');
    await act(async () => screens.resolve(connection('screenshots', false, 4)));
    expect(screenTab.textContent).toContain('(4)');
    expect(flowTab.textContent).toBe('플로우');
    await act(async () => screenTab.focus());
    await act(async () => screenTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })));
    expect(document.activeElement).toBe(flowTab);
    expect(screenTab.getAttribute('aria-selected')).toBe('true');
    expect(mocks.params.has('tab')).toBe(false);
    expect(mocks.query).toHaveBeenCalledTimes(2);

    await act(async () => flowTab.click());
    expect(mocks.params.get('tab')).toBe('flows');
    expect(document.activeElement).toBe(flowTab);
    expect(flowTab.getAttribute('aria-selected')).toBe('true');
    expect(screenPanel?.hidden).toBe(true);
    expect(flowPanel?.textContent).toContain('불러오는 중');

    await act(async () => flows.reject(new Error('flow fixture failed')));
    expect(document.activeElement).toBe(flowTab);
    expect(screenTab.textContent).toContain('(4)');
    expect(flowTab.textContent).toBe('플로우');
    const retry = flowPanel?.querySelector('button');
    expect(retry?.textContent).toBe('다시 시도');
    await act(async () => retry?.click());
    expect(screenTab.textContent).toContain('(4)');
    expect(flowTab.textContent).toBe('플로우');
    await act(async () => retriedFlows.resolve(connection('flows')));
    expect(flowPanel?.textContent).toContain('저장한 플로우가 없어요.');
    expect(flowTab.textContent).toContain('(0)');
    expect(screenTab.textContent).toContain('(4)');
    expect(document.activeElement).toBe(flowTab);
    expect(mocks.query.mock.calls.map(([request]) => request.query)).toEqual([
      MyVisualSavedScreenshotsDocument,
      MyVisualSavedFlowsDocument,
      MyVisualSavedFlowsDocument,
    ]);
  });

  it('offers the first page when the saved items of a later page are gone', async () => {
    mocks.params = new URLSearchParams({ after: 'boundary', trail: '' });
    mocks.query.mockImplementation(async ({ query }) =>
      query === MyVisualSavedFlowsDocument ? connection('flows') : connection('screenshots', false, 24)
    );
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(SavesExplorer)));
    await signIn('A');

    expect(host.textContent).toContain('이 페이지에는 저장한 항목이 없어요.');
    const first = Array.from(host.querySelectorAll('a')).find(link => link.textContent === '첫 페이지로');
    expect(first?.getAttribute('href')).toBe('/saves');
  });

  it.each([
    [{ screenType: null, platform: null }, '토스'],
    [{ screenType: 'SEARCH', platform: null }, '토스·검색'],
    [{ screenType: null, platform: 'IOS' }, '토스·iOS'],
  ])('shows only what is known about a saved screen: %o', async (classification, expected) => {
    mocks.query.mockImplementation(async ({ query }) => {
      if (query === MyVisualSavedFlowsDocument) return connection('flows');
      const saved = connection('screenshots', false, 1);
      const node = {
        id: 'screen',
        title: '송금 화면',
        imageUrl: '/fixture.svg',
        product: { id: 'toss', name: '토스' },
        ...classification,
      };
      return {
        data: { myVisualSavedScreenshots: { ...saved.data.myVisualSavedScreenshots, edges: [{ node }] } },
      };
    });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(SavesExplorer)));
    await signIn('A');

    const link = host.querySelector('a[href="/screenshots/screen"]')!;
    expect(link.nextElementSibling?.textContent).toBe(expected);
  });

  it('leaves the browser back shortcut alone on a tab', async () => {
    mocks.query.mockImplementation(async ({ query }) =>
      connection(query === MyVisualSavedFlowsDocument ? 'flows' : 'screenshots')
    );
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(SavesExplorer)));
    await signIn('A');
    const [screenTab] = host.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    await act(async () => screenTab.focus());
    const back = new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true });
    await act(async () => screenTab.dispatchEvent(back));

    expect(back.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(screenTab);
  });

  it('shows the flow count when flows load before the selected screenshots tab', async () => {
    const screens = deferred<ReturnType<typeof connection>>();
    const flows = deferred<ReturnType<typeof connection>>();
    mocks.query.mockReturnValueOnce(screens.promise).mockReturnValueOnce(flows.promise);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(SavesExplorer)));
    const [screenTab, flowTab] = host.querySelectorAll<HTMLButtonElement>('[role="tab"]');

    await signIn('A');
    await act(async () => flows.resolve(connection('flows', false, 2)));
    expect(screenTab.getAttribute('aria-selected')).toBe('true');
    expect(screenTab.textContent).toBe('화면');
    expect(flowTab.textContent).toContain('(2)');

    await act(async () => screens.resolve(connection('screenshots')));
    expect(screenTab.textContent).toContain('(0)');
    expect(flowTab.textContent).toContain('(2)');
  });
});

describe('saved account state', () => {
  it('keeps sign-out recovery available if Firebase clears the active account before reporting an error', async () => {
    const firstAttempt = deferred<void>();
    authService.signOut.mockReturnValueOnce(firstAttempt.promise).mockResolvedValueOnce(undefined);
    mocks.query.mockImplementation(async ({ query }) =>
      connection(query === MyVisualSavedFlowsDocument ? 'flows' : 'screenshots')
    );
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(SavesExplorer)));
    await signIn('A');
    const logout = Array.from(host.querySelectorAll('button')).find(button => button.textContent === '로그아웃')!;
    await act(async () => {
      logout.focus();
      logout.click();
    });
    await signIn(null);
    expect(host.textContent).not.toContain('A@example.test');
    expect(host.textContent).not.toContain('Google로 로그인');
    await act(async () => firstAttempt.reject(new Error('unable to remove persisted account')));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('로그아웃하지 못했어요');
    expect(host.textContent).not.toContain('Google로 로그인');
    expect(document.activeElement).toBe(logout);
    expect(logout.textContent).toBe('로그아웃 다시 시도');
    await act(async () => root!.render(null));
    await act(async () => root!.render(createElement(SavesExplorer)));
    await signIn(null);
    const retry = Array.from(host.querySelectorAll('button')).find(
      button => button.textContent === '로그아웃 다시 시도'
    )!;
    expect(retry).toBeDefined();
    await act(async () => {
      retry.focus();
      retry.click();
    });
    expect(authService.signOut).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.textContent).toContain('Google로 로그인');
    expect(document.activeElement?.textContent).toContain('Google로 로그인');
  });

  it('shows the active account and waits for sign-out confirmation before switching saved lists', async () => {
    const firstAttempt = deferred<void>();
    const confirmation = deferred<void>();
    authService.signOut.mockReturnValueOnce(firstAttempt.promise).mockReturnValueOnce(confirmation.promise);
    let owner = '첫 번째';
    mocks.query.mockImplementation(async ({ query }) => {
      if (query === MyVisualSavedFlowsDocument) return connection('flows');
      return {
        data: {
          myVisualSavedScreenshots: {
            edges: [
              {
                node: {
                  id: owner,
                  title: `${owner} 계정 화면`,
                  imageUrl: '/fixture.svg',
                  product: { id: 'product' },
                },
              },
            ],
            totalCount: 1,
            pageInfo: { hasNextPage: false },
          },
        },
      };
    });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(SavesExplorer)));
    await signIn('A');

    const text = () => host.textContent;
    const logout = () => Array.from(host.querySelectorAll('button')).find(button => button.textContent === '로그아웃');
    expect(text()).toContain('A@example.test');
    expect(text()).toContain('첫 번째 계정 화면');
    const button = logout()!;
    await act(async () => {
      button.focus();
      button.click();
      button.click();
    });
    expect(authService.signOut).toHaveBeenCalledTimes(1);
    expect(button.getAttribute('aria-busy')).toBe('true');
    await act(async () => firstAttempt.reject(new Error('sign-out failed')));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('로그아웃하지 못했어요');
    expect(text()).toContain('첫 번째 계정 화면');
    expect(document.activeElement).toBe(logout());

    await act(async () => logout()?.click());
    expect(authService.signOut).toHaveBeenCalledTimes(2);
    expect(text()).toContain('로그아웃 중');
    expect(text()).not.toContain('Google로 로그인');
    await signIn(null);
    await act(async () => confirmation.resolve());
    expect(text()).toContain('Google로 로그인');
    expect(text()).not.toContain('A@example.test');
    expect(text()).not.toContain('첫 번째 계정 화면');
    expect(document.activeElement?.textContent).toContain('Google로 로그인');

    owner = '두 번째';
    await signIn('B');
    expect(text()).toContain('B@example.test');
    expect(text()).toContain('두 번째 계정 화면');
    expect(text()).not.toContain('첫 번째 계정 화면');
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it('ends account loading after a token failure so the login recovery control can render', async () => {
    const current = await mount(() => useSavesPage());
    expect(current().status).toBe('loading');
    await act(async () => mocks.authErrors.forEach(onError => onError()));
    expect(current().status).toBe('login-required');
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('reacts to login/logout and isolates initial tab failures and pending pages', async () => {
    const shots = deferred<ReturnType<typeof connection>>();
    mocks.query.mockImplementation(({ query, variables }) => {
      if (variables.after != null) return Promise.reject(new Error('page failed'));
      return query === MyVisualSavedScreenshotsDocument ? shots.promise : Promise.resolve(connection('flows', true));
    });
    const current = await mount(() => useSavesPage());
    await signIn(null);
    expect(current().status).toBe('login-required');
    await signIn('A');
    expect(current().status).toBe('loading');
    await act(async () => current().onTabChange('flows'));
    expect(current().status).toBe('loaded');
    await act(async () => {
      shots.reject(new Error('screenshots failed'));
    });
    expect(current().status).toBe('loaded');
    const loaded = current();
    if (loaded.status !== 'loaded') throw new Error('expected loaded');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => navigate(loaded.pagination.nextHref!));
    expect(current()).toMatchObject({ status: 'error', pagination: { page: 2 } });
    await act(async () => current().onTabChange('screenshots'));
    expect(current().status).toBe('error');
    await signIn(null);
    expect(current().status).toBe('login-required');
    expect(localStorage.length).toBe(0);
  });

  it('reads the refused lists again when the same account signs in again, and stays on the page it had open', async () => {
    let expired = true;
    const requested: { operation: string | undefined; after: unknown }[] = [];
    activeClient = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            requested.push({ operation: operation.operationName, after: operation.variables['after'] });
            const kind = operation.operationName === 'MyVisualSavedFlows' ? 'flows' : 'screenshots';
            observer.next(
              expired
                ? { errors: [{ message: '세션을 다시 확인해 주세요.', extensions: { code: 'UNAUTHENTICATED' } }] }
                : connection(kind, false, 3)
            );
            observer.complete();
          })
      ),
    });
    mocks.params = new URLSearchParams({ tab: 'flows', after: 'boundary', trail: '' });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(SavesExplorer)));
    await signIn('A');
    await vi.waitFor(() => expect(host.textContent).toContain('Google로 로그인'));

    expired = false;
    requested.length = 0;
    authService.signInWithGoogle.mockResolvedValue('A');
    await act(async () => host.querySelector('button')!.click());
    await signIn('A');
    await vi.waitFor(() => expect(host.querySelector('[role="tab"]')?.textContent).toContain('(3)'));
    expect(host.textContent).not.toContain('Google로 로그인');
    expect(requested).toEqual([
      { operation: 'MyVisualSavedScreenshots', after: undefined },
      { operation: 'MyVisualSavedFlows', after: 'boundary' },
    ]);
    expect(mocks.params.toString()).toBe('tab=flows&after=boundary&trail=');

    requested.length = 0;
    await signIn('A');
    expect(requested).toEqual([]);
    (activeClient as ApolloClient).stop();
  });

  it.each([
    ['tab=flows', 'tab=flows'],
    ['tab=flows&after=boundary&trail=', 'tab=flows'],
    ['', ''],
  ])('opens the tab that was on screen after signing in from "/saves?%s"', async (opened, expected) => {
    mocks.query.mockImplementation(async ({ query }) =>
      connection(query === MyVisualSavedFlowsDocument ? 'flows' : 'screenshots')
    );
    mocks.params = new URLSearchParams(opened);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(SavesExplorer)));
    await signIn(null);
    authService.signInWithGoogle.mockResolvedValue('A');
    await act(async () => host.querySelector('button')!.click());
    await signIn('A');
    expect(mocks.params.toString()).toBe(expected);
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain(
      expected === '' ? '화면' : '플로우'
    );
  });

  it('opens the next page again for an account that came back after another one', async () => {
    const pages = ['', '-page-2', '-page-3'];
    let account = 'A';
    mocks.query.mockImplementation(async ({ variables }) => {
      const page = pages.findIndex(suffix => `${account}${suffix}` === (variables.after ?? account));
      if (page < 0) throw new Error('the cursor belongs to another account');
      const id = `${account} 계정 ${page + 1}쪽`;
      return {
        data: {
          myVisualSavedScreenshots: {
            edges: [{ node: { id, title: id, imageUrl: '/fixture.svg', product: { id: 'product' } } }],
            totalCount: 3,
            pageInfo: { hasNextPage: page < 2, endCursor: page < 2 ? `${account}${pages[page + 1]}` : null },
          },
        },
      };
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const current = await mount(() => useSavesPage());
    const loaded = () => {
      const state = current();
      if (state.status !== 'loaded') throw new Error(`expected loaded, got ${state.status}`);
      return state;
    };
    const switchTo = async (next: string) => {
      account = next;
      await signIn(next);
    };
    const openNext = async () => act(async () => navigate(loaded().pagination.nextHref!));

    await switchTo('A');
    await openNext();
    const secondPage = `/saves?${mocks.params}`;
    await openNext();
    expect(loaded().screenshotCards.map(card => card.title)).toEqual(['A 계정 3쪽']);
    await switchTo('B');
    await act(async () => navigate(secondPage));
    await switchTo('A');
    expect(loaded().screenshotCards.map(card => card.title)).toEqual(['A 계정 1쪽']);

    await openNext();
    expect(loaded().screenshotCards.map(card => card.title)).toEqual(['A 계정 2쪽']);
  });

  it('starts from the first page when the account seen first comes back after another account paged on', async () => {
    mocks.query.mockResolvedValue(connection('screenshots', true, 30));
    mocks.params = new URLSearchParams();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(SavesExplorer)));
    await signIn('Z');
    await signIn(null);
    await signIn('A');
    await act(async () => navigate('/saves?after=owned-by-A&trail='));
    mocks.query.mockClear();
    await signIn('Z');
    expect(mocks.query.mock.calls.map(([{ variables }]) => variables['after'])).toEqual([undefined, undefined]);
    expect(mocks.params.get('after')).toBeNull();
  });

  it('reads each list once when another account signs in after a refusal', async () => {
    mocks.query.mockRejectedValue(
      new CombinedGraphQLErrors({ errors: [{ message: 'Unauthorized', extensions: { code: 'UNAUTHENTICATED' } }] })
    );
    const current = await mount(() => useSavesPage());
    await signIn('A');
    expect(current().status).toBe('login-required');
    mocks.query.mockReset();
    mocks.query.mockImplementation(async ({ query }) =>
      connection(query === MyVisualSavedFlowsDocument ? 'flows' : 'screenshots')
    );
    await signIn('B');
    expect(current().status).toBe('loaded');
    expect(mocks.query).toHaveBeenCalledTimes(2);
  });

  it('ignores old account results after another account signs in', async () => {
    const old = deferred<ReturnType<typeof connection>>();
    mocks.query.mockReturnValue(old.promise);
    const current = await mount(() => useSavesPage());
    await signIn('A');
    mocks.query.mockImplementation(({ query }) =>
      Promise.resolve(connection(query === MyVisualSavedFlowsDocument ? 'flows' : 'screenshots'))
    );
    await signIn('B');
    expect(current().status).toBe('loaded');
    await act(async () => old.reject(new Error('old account failed')));
    expect(current().status).toBe('loaded');
  });
  it('refreshes retained save buttons on login and prevents an old account mutation updating the new account', async () => {
    mocks.query.mockResolvedValue({ data: { visualScreenshotSaveStatus: { saved: false } } });
    const pending = deferred<{ data: { setVisualScreenshotSave: { saved: boolean } } }>();
    mocks.mutate.mockReturnValue(pending.promise);
    const current = await mount(() => useVisualSaveButton({ kind: 'screenshot', id: 's', enabled: true }));
    await signIn(null);
    expect(current().needsLogin).toBe(true);
    await signIn('A');
    expect(current().needsLogin).toBe(false);
    await act(async () => {
      current().toggle();
      current().toggle();
    });
    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    await signIn('B');
    await act(async () => pending.resolve({ data: { setVisualScreenshotSave: { saved: true } } }));
    expect(current().saved).toBe(false);
    expect(current().isToggling).toBe(false);
  });
  it('reopens the page in the URL after returning from a detail page', async () => {
    mocks.params = new URLSearchParams('tab=flows&trail=&after=flows-boundary');
    mocks.query.mockImplementation(({ query }) =>
      Promise.resolve(connection(query === MyVisualSavedFlowsDocument ? 'flows' : 'screenshots'))
    );
    const current = await mount(() => useSavesPage());
    await signIn('A');
    const flowRequests = mocks.query.mock.calls
      .map(([request]) => request)
      .filter(request => request.query === MyVisualSavedFlowsDocument);
    expect(flowRequests.map(request => request.variables)).toEqual([{ first: 24, after: 'flows-boundary' }]);
    expect(current()).toMatchObject({
      status: 'loaded',
      tab: 'flows',
      pagination: { page: 2, previousHref: '/saves?tab=flows' },
    });
  });

  it('keeps a pending page request on its originating tab', async () => {
    const more = deferred<ReturnType<typeof connection>>();
    mocks.query.mockImplementation(({ query, variables }) =>
      variables.after != null
        ? more.promise
        : Promise.resolve(connection(query === MyVisualSavedFlowsDocument ? 'flows' : 'screenshots', true))
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const current = await mount(() => useSavesPage());
    await signIn('A');
    const loaded = current();
    if (loaded.status !== 'loaded') throw new Error('expected loaded');
    await act(async () => navigate(loaded.pagination.nextHref!));
    expect(current().status).toBe('loading');
    await act(async () => current().onTabChange('flows'));
    expect(current().status).toBe('loaded');
    await act(async () => more.reject(new Error('page failed')));
    expect(current().status).toBe('loaded');
    await act(async () => current().onTabChange('screenshots'));
    expect(current()).toMatchObject({ status: 'loaded', pagination: { page: 1 } });
    expect(mocks.query.mock.calls.at(-1)?.[0].variables).toEqual({ first: 24, page: 0 });
  });
  it.each(['screenshots', 'flows'] as const)(
    '%s는 실패한 다음 페이지를 같은 경계로 다시 읽고 다른 계정으로 바뀌면 첫 페이지로 돌아간다',
    async kind => {
      const card = (id: string) => ({
        id,
        imageUrl: '/fixture.svg',
        imageAlt: id,
        title: id,
        platform: 'WEB',
        flowType: 'SEARCH',
        stepCount: 1,
        coverScreenshot: { id, imageUrl: '/fixture.svg', imageAlt: id },
        product: {
          id: 'product',
          name: 'Product',
          slug: 'product',
          logoUrl: '',
          summary: '',
        },
      });
      const field = kind === 'screenshots' ? 'myVisualSavedScreenshots' : 'myVisualSavedFlows';
      let attempts = 0;
      mocks.query.mockImplementation(({ query, variables }) => {
        const target = query === MyVisualSavedScreenshotsDocument ? 'screenshots' : 'flows';
        if (target !== kind) return Promise.resolve(connection(target));
        if (variables.after) {
          expect(variables.after).toBe('stable-boundary');
          if (++attempts === 1) return Promise.reject(new Error('synthetic failure'));
          return Promise.resolve({
            data: {
              [field]: {
                totalCount: 26,
                edges: [{ node: card('s23') }, { node: card('s24') }],
                pageInfo: { hasNextPage: false, endCursor: 'last' },
              },
            },
          });
        }
        return Promise.resolve({
          data: {
            [field]: {
              totalCount: 25,
              edges: Array.from({ length: 24 }, (_, i) => ({
                node: card(`s${i}`),
              })),
              pageInfo: { hasNextPage: true, endCursor: 'stable-boundary' },
            },
          },
        });
      });
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const current = await mount(() => useSavesPage(kind));
      await signIn('A');
      const load = () => {
        const state = current();
        if (state.status !== 'loaded') throw new Error('loaded');
        return state;
      };
      await act(async () => navigate(load().pagination.nextHref!));
      const failed = current();
      if (failed.status !== 'error') throw new Error('expected the second page to fail');
      expect(failed.pagination).toMatchObject({ page: 2, previousHref: '/saves' });
      await act(async () => failed.retry());
      expect((kind === 'screenshots' ? load().screenshotCards : load().flowCards).map(card => card.id)).toEqual([
        's23',
        's24',
      ]);
      expect(load().pagination).toMatchObject({ page: 2, nextHref: null });
      await signIn('B');
      expect(mocks.params.has('after')).toBe(false);
      expect(mocks.query.mock.calls.at(-1)?.[0].variables.after).toBeUndefined();
    }
  );

  it('retries only the failed tab and keeps the other tab’s cards without reading them again', async () => {
    const requests: Array<{
      name: string;
      variables: Record<string, unknown>;
      respond: (result: ApolloLink.Result) => void;
    }> = [];
    const apollo = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            requests.push({
              name: operation.operationName!,
              variables: operation.variables,
              respond: result => {
                observer.next(result);
                observer.complete();
              },
            });
          })
      ),
    });
    activeClient = apollo;
    const screenshots = (start: number, end: number, cursor: string | null) => ({
      data: {
        myVisualSavedScreenshots: {
          totalCount: 26,
          edges: Array.from({ length: end - start }, (_, i) => ({
            node: {
              id: `screen-${start + i}`,
              product: { id: 'product', name: 'Product', slug: 'product' },
            },
          })),
          pageInfo: { endCursor: cursor, hasNextPage: cursor !== null },
        },
      },
    });
    const flows = () => requests.filter(request => request.name === 'MyVisualSavedFlows');
    const screens = () => requests.filter(request => request.name === 'MyVisualSavedScreenshots');
    const failure = { errors: [{ message: 'Flow list unavailable' }] };
    try {
      const current = await mount(() => useSavesPage());
      const retryFlows = async () => {
        await act(async () => current().onTabChange('flows'));
        const state = current();
        if (state.status !== 'error') throw new Error('expected flows to be retryable');
        await act(async () => state.retry());
        expect(current().status).toBe('loading');
      };

      await signIn('A');
      await act(async () => {
        screens()[0]!.respond(screenshots(0, 24, 'screen-23'));
        flows()[0]!.respond(failure);
      });
      await retryFlows();
      await act(async () => flows()[1]!.respond(connection('flows')));
      expect(current()).toMatchObject({ status: 'loaded', flowCards: [] });

      await act(async () => current().onTabChange('screenshots'));
      const retained = current();
      if (retained.status !== 'loaded') throw new Error('expected retained screen page');
      expect(retained.screenshotCards).toHaveLength(24);
      expect(screens()).toHaveLength(1);

      await act(async () => navigate(retained.pagination.nextHref!));
      await act(async () => screens()[1]!.respond(screenshots(24, 25, null)));
      const second = current();
      if (second.status !== 'loaded') throw new Error('expected second screen page');
      expect(second.screenshotCards.map(card => card.id)).toEqual(['screen-24']);
      expect(second.pagination).toMatchObject({ page: 2, nextHref: null });
      expect(screens().map(request => request.variables)).toEqual([
        { first: 24, page: 0 },
        { first: 24, after: 'screen-23' },
      ]);
      expect(flows().map(request => request.variables)).toEqual(Array(2).fill({ first: 24, page: 0 }));
    } finally {
      await act(async () => root?.unmount());
      root = undefined;
      apollo.stop();
    }
  });

  it('uses separate real Apollo requests across account switches, including status and pagination', async () => {
    let account = 'A';
    const requests: Array<{ account: string; operation: string; after?: string; respond: () => void }> = [];
    const apollo = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            const owner = account;
            const name = operation.operationName;
            if (!name) throw new Error('Expected a named save operation');
            const after = operation.variables.after as string | undefined;
            requests.push({
              account: owner,
              operation: name,
              after,
              respond: () => {
                const field =
                  name === 'VisualScreenshotSaveStatus'
                    ? 'visualScreenshotSaveStatus'
                    : name === 'VisualFlowSaveStatus'
                      ? 'visualFlowSaveStatus'
                      : name === 'MyVisualSavedScreenshots'
                        ? 'myVisualSavedScreenshots'
                        : 'myVisualSavedFlows';
                observer.next({
                  data: {
                    [field]: name.includes('SaveStatus')
                      ? { saved: owner === 'A' }
                      : {
                          totalCount: owner === 'A' ? 9 : 2,
                          edges: [
                            {
                              node: {
                                id: `${owner}-${name}-${after ? 'next' : 'first'}`,
                                product: { id: 'product' },
                                coverScreenshot: { id: 'cover' },
                              },
                            },
                          ],
                          pageInfo: {
                            hasNextPage: true,
                            endCursor: `${owner}-${name}-${after ? 'second' : 'first'}-boundary`,
                          },
                        },
                  },
                });
                observer.complete();
              },
            });
          })
      ),
    });
    activeClient = apollo;
    try {
      const current = await mount(() => ({
        page: useSavesPage(),
        screenshot: useVisualSaveButton({ kind: 'screenshot', id: 's', enabled: true }),
        flow: useVisualSaveButton({ kind: 'flow', id: 'f', enabled: true }),
      }));
      await signIn('A');
      expect(requests.filter(request => request.account === 'A')).toHaveLength(4);
      account = 'B';
      await signIn('B');
      expect(requests.filter(request => request.account === 'B')).toHaveLength(4);
      await act(async () => requests.filter(request => request.account === 'A').forEach(request => request.respond()));
      expect(current().page.status).toBe('loading');
      expect(current().screenshot.saved).toBe(false);
      await act(async () => current().page.onTabChange('flows'));
      expect(current().page.status).toBe('loading');
      expect(current().flow.saved).toBe(false);
      await act(async () => requests.filter(request => request.account === 'B').forEach(request => request.respond()));
      expect(current().page).toMatchObject({
        status: 'loaded',
        totalCounts: { screenshots: 2, flows: 2 },
        screenshotCards: [{ id: 'B-MyVisualSavedScreenshots-first' }],
        flowCards: [{ id: 'B-MyVisualSavedFlows-first' }],
      });
      expect(current().screenshot.saved).toBe(false);
      expect(current().flow.saved).toBe(false);
      const toNextPage = async () => {
        const state = current().page;
        if (state.status !== 'loaded') throw new Error('expected loaded');
        await act(async () => navigate(state.pagination.nextHref!));
      };
      await toNextPage();
      const oldPage = requests.find(
        request => request.account === 'B' && request.operation === 'MyVisualSavedFlows' && request.after
      );
      if (!oldPage) throw new Error('expected a pending page for the old account');
      account = 'C';
      await signIn('C');
      expect(current().page.totalCounts).toEqual({ screenshots: null, flows: null });
      expect(mocks.params.has('after')).toBe(false);
      expect(requests.filter(request => request.account === 'C' && request.after)).toEqual([]);
      await act(async () => requests.filter(request => request.account === 'C').forEach(request => request.respond()));
      await act(async () => oldPage.respond());
      expect(current().page).toMatchObject({
        status: 'loaded',
        flowCards: [{ id: 'C-MyVisualSavedFlows-first' }],
        pagination: { page: 1 },
      });
      await toNextPage();
      const newPage = requests.find(
        request => request.account === 'C' && request.operation === 'MyVisualSavedFlows' && request.after
      );
      expect(newPage?.after).toBe('C-MyVisualSavedFlows-first-boundary');
      await act(async () => newPage!.respond());
      expect(current().page).toMatchObject({
        status: 'loaded',
        flowCards: [{ id: 'C-MyVisualSavedFlows-next' }],
        pagination: { page: 2 },
      });
    } finally {
      await act(async () => root?.unmount());
      root = undefined;
      apollo.stop();
    }
  });
});

describe.each(['screenshot', 'flow'] as const)('%s 저장 의도', kind => {
  it.each([false, true])('초기 저장 %s에서 DB commit 뒤 응답 유실을 같은 목표로 재시도한다', async initialSaved => {
    let persisted = initialSaved;
    let loseResponse = true;
    const goals: unknown[] = [];
    activeClient = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            if (operation.operationName?.includes('SaveStatus')) {
              observer.next({
                data: {
                  [kind === 'screenshot' ? 'visualScreenshotSaveStatus' : 'visualFlowSaveStatus']: { saved: persisted },
                },
              });
              observer.complete();
              return;
            }
            const goal = operation.variables.input?.saved;
            goals.push(goal);
            persisted = typeof goal === 'boolean' ? goal : !persisted;
            if (loseResponse) {
              loseResponse = false;
              observer.error(new Error('response lost after commit'));
              return;
            }
            observer.next({
              data: {
                [kind === 'screenshot' ? 'setVisualScreenshotSave' : 'setVisualFlowSave']: { saved: persisted },
              },
            });
            observer.complete();
          })
      ),
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const current = await mount(() => useVisualSaveButton({ kind, id: 'target', enabled: true }));
    await signIn('A');
    await act(async () => current().toggle());
    expect(persisted).toBe(!initialSaved);
    expect(current().toggleError).toBe(true);
    await act(async () => current().retry());
    expect(persisted).toBe(!initialSaved);
    expect(goals).toEqual([!initialSaved, !initialSaved]);
    expect(current()).toMatchObject({
      saved: !initialSaved,
      toggleError: false,
      isToggling: false,
    });
    await act(async () => current().toggle());
    expect(persisted).toBe(initialSaved);
    expect(goals).toEqual([!initialSaved, !initialSaved, initialSaved]);
    (activeClient as ApolloClient).stop();
  });

  it('대상이 바뀌면 실패한 저장 목표를 버리고 새 대상 상태로 조작한다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.query.mockImplementation(({ variables }) =>
      Promise.resolve({
        data: {
          [kind === 'screenshot' ? 'visualScreenshotSaveStatus' : 'visualFlowSaveStatus']: {
            saved: variables.id === 'new',
          },
        },
      })
    );
    mocks.mutate.mockRejectedValueOnce(new Error('old response lost')).mockResolvedValue({
      data: { [kind === 'screenshot' ? 'setVisualScreenshotSave' : 'setVisualFlowSave']: { saved: false } },
    });
    const current = await mount(() => {
      const [id, setId] = useState('old');
      return { ...useVisualSaveButton({ kind, id, enabled: true }), setId };
    });
    await signIn('A');
    await act(async () => current().toggle());
    expect(current().toggleError).toBe(true);
    await act(async () => current().setId('new'));
    expect(current()).toMatchObject({ saved: true, toggleError: false });
    await act(async () => current().toggle());
    expect(mocks.mutate.mock.lastCall?.[0].variables).toEqual({ input: { id: 'new', saved: false } });
    expect(current().saved).toBe(false);
  });

  it('초기 조회 전에는 저장하지 않고 확인한 상태에서 목표를 정한다', async () => {
    const status = deferred<{ data: Record<string, { saved: boolean }> }>();
    mocks.query.mockReturnValue(status.promise);
    mocks.mutate.mockResolvedValue({
      data: {
        [kind === 'screenshot' ? 'setVisualScreenshotSave' : 'setVisualFlowSave']: { saved: true },
      },
    });
    const current = await mount(() => useVisualSaveButton({ kind, id: 'target', enabled: true }));
    await signIn('A');
    await act(async () => current().toggle());
    expect(mocks.mutate).not.toHaveBeenCalled();
    await act(async () =>
      status.resolve({
        data: {
          [kind === 'screenshot' ? 'visualScreenshotSaveStatus' : 'visualFlowSaveStatus']: { saved: false },
        },
      })
    );
    await act(async () => current().toggle());
    expect(current().saved).toBe(true);
    expect(mocks.mutate).toHaveBeenCalledTimes(1);
  });
});

describe('suggestion request timing', () => {
  it('invalidates an in-flight request immediately on new input, before its debounce', async () => {
    vi.useFakeTimers();
    const old = deferred<{
      data: { visualAppSuggestions: Array<{ id: string; name: string; slug: string; logoUrl: string }> };
    }>();
    mocks.search.mockReturnValueOnce(old.promise).mockResolvedValue({ data: { visualAppSuggestions: [] } });
    const current = await mount(() => useProductSearchSuggest());
    await act(async () => current().suggest('old'));
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    await act(async () => current().suggest('new'));
    await act(async () =>
      old.resolve({ data: { visualAppSuggestions: [{ id: 'old', name: 'Old', slug: 'old', logoUrl: '' }] } })
    );
    expect(current().suggestions).toEqual([]);
    expect(current().status).toBe('searching');
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(current().status).toBe('done');
    await act(async () => current().suggest(''));
    expect(current().suggestions).toEqual([]);
  });
  it('connects the active keyboard option to the input and clears it when options close', async () => {
    const suggestion = { id: 'p', name: 'Product', slug: 'product', logoUrl: '' };
    function Search({ open }: { open: boolean }) {
      const inputRef = useRef<HTMLInputElement>(null);
      return createElement(
        'div',
        null,
        createElement('input', { id: 'search', ref: inputRef }),
        createElement(ProductSearchSuggest, {
          inputId: 'search',
          inputRef,
          inputValue: 'p',
          suggestions: open ? [suggestion] : [],
          status: 'done',
          onSelect: vi.fn(),
          onClose: vi.fn(),
          onReopen: vi.fn(),
        })
      );
    }
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(Search, { open: true })));
    const input = host.querySelector('input')!;
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    expect(input.getAttribute('aria-activedescendant')).toBe(host.querySelector('[role=option]')?.id);
    await act(async () => root!.render(createElement(Search, { open: false })));
    expect(input.hasAttribute('aria-activedescendant')).toBe(false);
  });
});

it('preserves partially readable collections rather than persisting a filtered subset', async () => {
  const raw = JSON.stringify([
    {
      id: 'c',
      name: 'Mixed',
      createdAt: 1,
      items: [
        { kind: 'screenshot', id: 's', title: 'Valid', imageUrl: '/a.png', href: '/screenshots/s', productName: 'App' },
        {
          kind: 'screenshot',
          id: 'bad',
          title: 'Unsafe',
          imageUrl: '/a.png',
          href: 'javascript:alert(1)',
          productName: 'App',
        },
      ],
    },
  ]);
  localStorage.setItem('darun-visual-collections-v1', raw);
  expect(await store.createCollection('New')).toBeNull();
  expect(await store.savedIn('screenshot', 's')).toHaveLength(1);
  await store.addToCollection('c', {
    kind: 'screenshot',
    id: 's',
    title: 'Valid',
    imageUrl: '/a.png',
    href: '/screenshots/s',
    productName: 'App',
  });
  expect(await store.deleteCollection('c')).toEqual({ status: 'failed' });
  expect(localStorage.getItem('darun-visual-collections-v1')).toBe(raw);
});

const KEY = 'darun-visual-collections-v1';
const item: store.SavedItem = {
  kind: 'screenshot',
  id: 's',
  title: 'Screen',
  imageUrl: '/a.png',
  href: '/screenshots/s',
  productName: 'App',
};
function deferCollectionWrites() {
  const release = deferred<void>();
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: async (_name: string, write: () => unknown) => {
        await release.promise;
        return write();
      },
    },
  });
  return release;
}

describe('browser collection write boundaries', () => {
  async function renderCollections(collections: store.NamedCollection[]) {
    localStorage.setItem(KEY, JSON.stringify(collections));
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(ToastProvider, null, createElement(Collections))));
  }

  it.each([
    ['First', 'Middle'],
    ['Middle', 'Last'],
    ['Last', 'Middle'],
  ])('focuses the neighboring removal button after removing %s', async (removed, expected) => {
    const items = ['First', 'Middle', 'Last'].map(title => ({
      ...item,
      id: title,
      title,
    }));
    await renderCollections([{ id: 'c', name: 'Collection', createdAt: 1, items }]);
    const removeButton = (title: string) =>
      host.querySelector<HTMLButtonElement>(`button[aria-label="${title} 항목을 컬렉션에서 제거"]`)!;
    const trigger = removeButton(removed);

    trigger.focus();
    await act(async () => trigger.click());

    expect(trigger.isConnected).toBe(false);
    expect(document.activeElement).toBe(removeButton(expected));
    expect(host.querySelector('[data-testid=toast-success]')?.textContent).toContain(
      `${removed} 항목을 컬렉션에서 뺐어요.`
    );
  });

  it('puts a removed item back in its original place when the removal is undone', async () => {
    const items = ['First', 'Middle', 'Last'].map(title => ({ ...item, id: title, title }));
    await renderCollections([{ id: 'c', name: 'Collection', createdAt: 1, items }]);
    const trigger = host.querySelector<HTMLButtonElement>('button[aria-label="Middle 항목을 컬렉션에서 제거"]')!;
    await act(async () => trigger.click());
    const undo = Array.from(host.querySelectorAll('button')).find(button => button.textContent === '되돌리기')!;
    await act(async () => undo.click());
    const titles = Array.from(host.querySelectorAll('button[data-remove-item]')).map(button =>
      button.getAttribute('aria-label')?.replace(' 항목을 컬렉션에서 제거', '')
    );
    expect(titles).toEqual(['First', 'Middle', 'Last']);
    const persisted = JSON.parse(localStorage.getItem(RECORD_KEY) ?? 'null') as unknown;
    expect(JSON.stringify(persisted)).toContain('Middle');
  });

  it('tells the reader when an undo cannot restore the item because its collection is gone', async () => {
    const items = ['First', 'Middle'].map(title => ({ ...item, id: title, title }));
    await renderCollections([{ id: 'c', name: 'Collection', createdAt: 1, items }]);
    const trigger = host.querySelector<HTMLButtonElement>('button[aria-label="Middle 항목을 컬렉션에서 제거"]')!;
    await act(async () => trigger.click());
    await act(async () => {
      await store.deleteCollection('c');
    });
    const undo = Array.from(host.querySelectorAll('button')).find(button => button.textContent === '되돌리기')!;
    await act(async () => undo.click());
    await vi.waitFor(() =>
      expect(host.querySelector('[data-testid=toast-error]')?.textContent).toContain(
        '컬렉션이 지워져 되돌리지 못했어요.'
      )
    );
  });

  it('focuses the same collection heading when its final item is removed', async () => {
    await renderCollections([
      { id: 'c', name: 'Collection', createdAt: 1, items: [item] },
      {
        id: 'other',
        name: 'Other collection',
        createdAt: 2,
        items: [{ ...item, id: 'other', title: 'Other' }],
      },
    ]);
    const trigger = host.querySelector<HTMLButtonElement>('button[aria-label="Screen 항목을 컬렉션에서 제거"]')!;
    trigger.focus();
    await act(async () => trigger.click());

    expect(trigger.isConnected).toBe(false);
    expect(document.activeElement).toBe(host.querySelector('#collection-c'));
    expect(host.querySelector('#collection-c')?.closest('section')?.textContent).toContain('담은 항목이 없어요.');
  });

  it.each(['body', 'main'])('restores focus after a pointer removal with focus on %s', async focusedElement => {
    const retained = { ...item, id: 'retained', title: 'Retained' };
    await renderCollections([{ id: 'c', name: 'Collection', createdAt: 1, items: [item, retained] }]);
    const main = document.createElement('main');
    main.tabIndex = -1;
    host.before(main);
    main.append(host);
    if (focusedElement === 'main') main.focus();
    expect(document.activeElement).toBe(focusedElement === 'main' ? main : document.body);

    const trigger = host.querySelector<HTMLButtonElement>('button[aria-label="Screen 항목을 컬렉션에서 제거"]')!;
    await act(async () => trigger.click());

    expect(trigger.isConnected).toBe(false);
    expect(document.activeElement).toBe(host.querySelector('button[aria-label="Retained 항목을 컬렉션에서 제거"]'));
  });

  it('focuses a newly added item when removal was waiting for the storage lock', async () => {
    const added = { ...item, id: 'added', title: 'Added' };
    const collection = { id: 'c', name: 'Collection', createdAt: 1, items: [item] };
    await renderCollections([collection]);
    const release = deferCollectionWrites();
    const trigger = host.querySelector<HTMLButtonElement>('button[aria-label="Screen 항목을 컬렉션에서 제거"]')!;
    trigger.focus();
    await act(async () => trigger.click());

    localStorage.setItem(KEY, JSON.stringify([{ ...collection, items: [item, added] }]));
    await act(async () => release.resolve());

    expect(trigger.isConnected).toBe(false);
    const next = host.querySelector('button[aria-label="Added 항목을 컬렉션에서 제거"]');
    expect(next).not.toBeNull();
    expect(document.activeElement).toBe(next);
  });

  it('continues focus restoration when a second pending pointer removal removes the focused row', async () => {
    const second = { ...item, id: 'second', title: 'Second' };
    const third = { ...item, id: 'third', title: 'Third' };
    await renderCollections([{ id: 'c', name: 'Collection', createdAt: 1, items: [item, second, third] }]);
    const main = document.createElement('main');
    main.tabIndex = -1;
    host.before(main);
    main.append(host);
    main.focus();

    const writes = [deferred<void>(), deferred<void>()];
    let nextWrite = 0;
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request: async (_name: string, write: () => unknown) => {
          await writes[nextWrite++].promise;
          return write();
        },
      },
    });
    const button = (title: string) =>
      host.querySelector<HTMLButtonElement>(`button[aria-label="${title} 항목을 컬렉션에서 제거"]`)!;
    const firstRemoval = button('Screen');
    const secondRemoval = button('Second');
    await act(async () => {
      firstRemoval.click();
      secondRemoval.click();
    });

    await act(async () => writes[0].resolve());
    expect(document.activeElement).toBe(secondRemoval);
    await act(async () => writes[1].resolve());
    expect(document.activeElement).toBe(button('Third'));
  });

  it('focuses the next collection heading after confirming deletion of a populated collection', async () => {
    await renderCollections([
      { id: 'previous', name: 'Previous collection', createdAt: 1, items: [] },
      { id: 'c', name: 'Collection', createdAt: 2, items: [item] },
      { id: 'next', name: 'Next collection', createdAt: 3, items: [] },
    ]);
    const section = host.querySelector('#collection-c')!.closest('section')!;
    const buttonWithText = (text: string) =>
      [...section.querySelectorAll('button')].find(button => button.textContent === text)!;
    await act(async () => buttonWithText('컬렉션 삭제').click());
    const confirm = buttonWithText('삭제 확인');
    confirm.focus();
    await act(async () => confirm.click());

    expect(section.isConnected).toBe(false);
    expect(document.activeElement).toBe(host.querySelector('#collection-next'));
    expect(host.querySelector('[role=status]')?.textContent).toContain('Collection 컬렉션을 삭제했습니다.');
  });

  it('focuses the previous collection heading when deleting the last of two collections', async () => {
    await renderCollections([
      { id: 'first', name: 'First collection', createdAt: 1, items: [] },
      { id: 'last', name: 'Last collection', createdAt: 2, items: [] },
    ]);
    const section = host.querySelector('#collection-last')!.closest('section')!;
    const trigger = section.querySelector('button')!;
    trigger.focus();
    await act(async () => trigger.click());

    expect(section.isConnected).toBe(false);
    expect(document.activeElement).toBe(host.querySelector('#collection-first'));
  });

  it('focuses a newly created collection when deletion was waiting for the storage lock', async () => {
    const collection = { id: 'c', name: 'Collection', createdAt: 1, items: [] };
    await renderCollections([collection]);
    const release = deferCollectionWrites();
    const trigger = host.querySelector<HTMLElement>('#collection-c')!.closest('section')!.querySelector('button')!;
    trigger.focus();
    await act(async () => trigger.click());

    localStorage.setItem(
      KEY,
      JSON.stringify([collection, { id: 'added', name: 'Added collection', createdAt: 2, items: [] }])
    );
    await act(async () => release.resolve());

    expect(trigger.isConnected).toBe(false);
    const next = host.querySelector('#collection-added');
    expect(next).not.toBeNull();
    expect(document.activeElement).toBe(next);
  });

  it('keeps the removal button and focus when removing an item fails', async () => {
    await renderCollections([{ id: 'c', name: 'Collection', createdAt: 1, items: [item] }]);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const trigger = host.querySelector<HTMLButtonElement>('button[aria-label="Screen 항목을 컬렉션에서 제거"]')!;
    trigger.focus();
    await act(async () => trigger.click());

    expect(trigger.isConnected).toBe(true);
    expect(document.activeElement).toBe(trigger);
    expect(host.querySelector('[role=status]')?.textContent).toBe('');
    expect(host.querySelector('[role=alert]')?.textContent).toContain('저장하지 못했습니다');
  });

  it.each(['{broken', '', '{"version":99,"collections":[]}', '[{"id":"broken"}]'])(
    'preserves raw corrupt value across all mutations: %s',
    async raw => {
      localStorage.setItem(KEY, raw);
      expect(await store.createCollection('New')).toBeNull();
      expect(await store.deleteCollection('c')).toEqual({ status: 'failed' });
      await store.addToCollection('c', item);
      expect(await store.removeFromCollection('c', 'screenshot', 's')).toEqual({ status: 'failed' });
      expect(localStorage.getItem(KEY)).toBe(raw);
    }
  );
  it('allows valid storage edits and keeps the persisted value when writing fails', async () => {
    localStorage.removeItem(KEY);
    const collection = await store.createCollection('Valid');
    expect(collection).not.toBeNull();
    await store.addToCollection(collection!.id, item);
    const raw = localStorage.getItem(RECORD_KEY);
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(await store.deleteCollection(collection!.id)).toEqual({ status: 'failed' });
    expect(localStorage.getItem(RECORD_KEY)).toBe(raw);
    set.mockRestore();
  });
  it('restores focus and announces successful collection deletion', async () => {
    localStorage.removeItem(KEY);
    await store.createCollection('Delete me');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(ToastProvider, null, createElement(Collections))));
    const button = [...host.querySelectorAll('button')].find(button => button.textContent === '컬렉션 삭제')!;
    button.focus();
    await act(async () => button.click());
    expect(document.activeElement?.getAttribute('aria-label')).toBe('새 컬렉션 이름');
    expect(host.querySelector('[role=status]')?.textContent).toContain('Delete me 컬렉션을 삭제했습니다.');
  });
  it('asks for confirmation when a collection gains an item while empty deletion waits for the lock', async () => {
    const raw = [{ id: 'c', name: 'Initially empty', createdAt: 1, items: [] }];
    localStorage.setItem(KEY, JSON.stringify(raw));
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(ToastProvider, null, createElement(Collections))));
    const release = deferCollectionWrites();
    const button = [...host.querySelectorAll('button')].find(button => button.textContent === '컬렉션 삭제')!;
    button.focus();
    await act(async () => button.click());

    // Another tab finishes its write before this one gets the lock.
    const populated = JSON.stringify([{ ...raw[0], items: [item] }]);
    localStorage.setItem(KEY, populated);
    await act(async () => release.resolve());

    expect(localStorage.getItem(KEY)).toBe(populated);
    expect(host.querySelector('[role=status]')?.textContent).toBe('');
    expect(host.textContent).toContain('1개 항목도 함께 삭제됩니다.');
    expect(document.activeElement?.textContent).toBe('취소');
    const confirm = [...host.querySelectorAll('button')].find(button => button.textContent === '삭제 확인')!;
    await act(async () => confirm.click());
    expect(JSON.parse(localStorage.getItem(RECORD_KEY)!).collections).toEqual([]);
    expect(host.querySelector('[role=status]')?.textContent).toContain('Initially empty 컬렉션을 삭제했습니다.');
  });

  describe('when another tab changes a collection while its deletion is being confirmed', () => {
    const second = { ...item, id: 'second', title: 'Second', href: '/screenshots/second' };
    const button = (text: string) =>
      [...host.querySelectorAll('button')].find(candidate => candidate.textContent === text)!;
    const stored = () => JSON.parse(localStorage.getItem(RECORD_KEY)!);
    const storeItems = (items: store.SavedItem[]) => {
      const record = stored();
      localStorage.setItem(
        RECORD_KEY,
        JSON.stringify({ ...record, collections: [{ ...record.collections[0], items }] })
      );
    };

    const changes: [string, store.SavedItem[], string][] = [
      ['an added item', [item, second], '2개 항목도 함께 삭제됩니다.'],
      ['a replaced item', [second], '1개 항목도 함께 삭제됩니다.'],
      ['an edited memo', [{ ...item, memo: 'Other tab memo' }], '1개 항목도 함께 삭제됩니다.'],
    ];
    describe.each(['before', 'after'] as const)('%s the change is shown', timing => {
      it.each(changes)('keeps %s and asks again', async (_change, items, question) => {
        await renderCollections([{ id: 'c', name: 'Collection', createdAt: 1, items: [item] }]);
        await act(async () => button('컬렉션 삭제').click());
        storeItems(items);
        if (timing === 'after') await act(async () => window.dispatchEvent(new Event('focus')));
        button('삭제 확인').focus();
        await act(async () => button('삭제 확인').click());

        expect(stored().collections[0].items).toEqual(items);
        expect(host.textContent).toContain('확인하는 사이 컬렉션 내용이 바뀌었습니다.');
        expect(host.textContent).toContain(question);
        expect(document.activeElement?.textContent).toBe('취소');

        await act(async () => button('삭제 확인').click());
        expect(stored().collections).toEqual([]);
      });
    });
  });

  it('keeps the focus that the user moved while an item removal waits', async () => {
    const retained = { ...item, id: 'b', title: 'Retained', href: '/screenshots/b' };
    localStorage.setItem(KEY, JSON.stringify([{ id: 'c', name: 'Collection', createdAt: 1, items: [item, retained] }]));
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(ToastProvider, null, createElement(Collections))));
    const release = deferCollectionWrites();
    const remove = host.querySelector<HTMLButtonElement>('button[aria-label="Screen 항목을 컬렉션에서 제거"]')!;
    const next = host.querySelector<HTMLAnchorElement>('a[href="/screenshots/b"]')!;

    remove.focus();
    await act(async () => remove.click());
    next.focus();
    await act(async () => release.resolve());

    expect(remove.isConnected).toBe(false);
    expect(document.activeElement).toBe(next);
    expect(host.querySelector('[data-testid=toast-success]')?.textContent).toContain(
      'Screen 항목을 컬렉션에서 뺐어요.'
    );
  });

  it('commits a late legacy save even when a newer legacy snapshot no longer contains it', async () => {
    const legacy = { id: 'c', name: 'Collection', createdAt: 1, items: [item] };
    const original = JSON.stringify([legacy]);
    const modern = { ...item, id: 'modern', title: 'Modern', href: '/screenshots/modern' };
    const late = { ...item, id: 'late', title: 'Late', href: '/screenshots/late' };
    localStorage.setItem(KEY, original);
    await store.addToCollection(legacy.id, modern);
    await store.removeFromCollection(legacy.id, item.kind, item.id);

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(ToastProvider, null, createElement(Collections))));
    const earlierWrite = JSON.stringify([{ ...legacy, items: [item, late] }]);
    await act(async () => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: KEY, newValue: earlierWrite, storageArea: sessionStorage })
      );
    });
    expect(JSON.parse(localStorage.getItem(RECORD_KEY)!).collections[0].items).toEqual([modern]);

    await act(async () => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: KEY, newValue: earlierWrite, storageArea: localStorage })
      );
    });

    expect(JSON.parse(localStorage.getItem(RECORD_KEY)!).collections[0].items).toEqual([modern, late]);
    expect(localStorage.getItem(KEY)).toBe(original);
    expect(host.textContent).toContain('Late');
    expect(host.textContent).not.toContain('Screen');
  });

  it('commits the first legacy save observed by an upgraded tab that has never edited', async () => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(ToastProvider, null, createElement(Collections))));
    expect(localStorage.getItem(RECORD_KEY)).toBeNull();

    const legacy = { id: 'c', name: 'Collection', createdAt: 1, items: [item] };
    const raw = JSON.stringify([legacy]);
    await act(async () => {
      localStorage.setItem(KEY, raw);
      window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: raw, storageArea: localStorage }));
    });

    expect(JSON.parse(localStorage.getItem(RECORD_KEY)!).collections).toEqual([legacy]);
    localStorage.removeItem(KEY);
    expect(await store.savedIn(item.kind, item.id)).toEqual([legacy]);
  });

  it('keeps a legacy value read before waiting for the import lock', async () => {
    const legacy = { id: 'c', name: 'Collection', createdAt: 1, items: [item] };
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(ToastProvider, null, createElement(Collections))));
    const release = deferCollectionWrites();

    await act(async () => {
      localStorage.setItem(KEY, JSON.stringify([legacy]));
      window.dispatchEvent(new Event('focus'));
    });
    expect(localStorage.getItem(RECORD_KEY)).toBeNull();
    await act(async () => {
      localStorage.removeItem(KEY);
      window.dispatchEvent(new Event('focus'));
    });
    expect(host.textContent).not.toContain('Screen');
    await act(async () => release.resolve());

    expect(JSON.parse(localStorage.getItem(RECORD_KEY)!).collections).toEqual([legacy]);
    expect(host.textContent).toContain('Screen');
  });

  it('keeps a failed legacy import pending without showing it as saved, then retries it', async () => {
    await store.createCollection('Modern');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(ToastProvider, null, createElement(Collections))));
    const record = localStorage.getItem(RECORD_KEY);
    const release = deferCollectionWrites();
    const raw = JSON.stringify([{ id: 'c', name: 'Legacy', createdAt: 1, items: [item] }]);

    await act(async () => {
      localStorage.setItem(KEY, raw);
      window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: raw, storageArea: localStorage }));
    });
    localStorage.removeItem(KEY);
    const writes = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new Error('temporary transaction failure');
    });
    await act(async () => release.resolve());
    expect(localStorage.getItem(RECORD_KEY)).toBe(record);
    expect(host.querySelector('[role=alert]')?.textContent).toContain('저장하지 못했습니다');
    expect(host.textContent).not.toContain('Screen');
    writes.mockRestore();

    await act(async () => window.dispatchEvent(new Event('focus')));
    expect(JSON.parse(localStorage.getItem(RECORD_KEY)!).collections[1].items).toEqual([item]);
    expect(host.querySelector('[role=alert]')).toBeNull();
    expect(host.textContent).toContain('Screen');
  });

  it('does not announce deletion or move focus on a failed write', async () => {
    localStorage.removeItem(KEY);
    await store.createCollection('Keep me');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(ToastProvider, null, createElement(Collections))));
    const button = [...host.querySelectorAll('button')].find(button => button.textContent === '컬렉션 삭제')!;
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    button.focus();
    await act(async () => button.click());
    expect(document.activeElement).toBe(button);
    expect(host.querySelector('[role=status]')?.textContent).toBe('');
    expect(host.querySelector('[role=alert]')).not.toBeNull();
    set.mockRestore();
  });
});
