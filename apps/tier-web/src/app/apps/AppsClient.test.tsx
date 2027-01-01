// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { AppListItem, fetchAppsPage } from './app-list';
import AppsClient from './AppsClient';

const { fetchPage, client } = vi.hoisted(() => ({
  fetchPage: vi.fn<typeof fetchAppsPage>(),
  client: {},
}));
vi.mock('@/utils/supabase/client', () => ({ createClient: () => client }));
vi.mock('./app-list', async importOriginal => ({
  ...(await importOriginal<typeof import('./app-list')>()),
  fetchAppsPage: fetchPage,
}));

vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  function subscribe(listener: () => void) {
    window.addEventListener('search-params-changed', listener);
    window.addEventListener('popstate', listener);
    return () => {
      window.removeEventListener('search-params-changed', listener);
      window.removeEventListener('popstate', listener);
    };
  }

  return {
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search)),
  };
});

let observeHistoryImmediately: boolean;

beforeEach(() => {
  observeHistoryImmediately = true;
  window.history.replaceState(null, '', '/apps');
  const pushState = window.history.pushState.bind(window.history);
  vi.spyOn(window.history, 'pushState').mockImplementation((...args) => {
    pushState(...args);
    if (observeHistoryImmediately) window.dispatchEvent(new Event('search-params-changed'));
  });
});

afterEach(() => vi.restoreAllMocks());

const SEARCH_FAILED = '검색 결과를 불러오지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.';
const LOAD_MORE_FAILED = '다음 앱 목록을 불러오지 못했습니다. 다시 시도해 주세요.';

type Page = Awaited<ReturnType<typeof fetchAppsPage>>;

function app(id: string, name = id): AppListItem {
  return { id, name, description: null, iconUrl: null, tier: 0 };
}

function cursor(id: string, name = id) {
  return { id, name };
}

test.each(['success', 'failure'] as const)(
  '최초 교차 뒤 재교차 없이 다음 페이지를 한 번씩 열고 %s를 처리한다',
  async outcome => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    fetchPage.mockReset();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private callback: IntersectionObserverCallback;
        constructor(callback: IntersectionObserverCallback) {
          this.callback = callback;
        }
        observe() {
          this.callback(
            [{ isIntersecting: true } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver
          );
        }
        disconnect() {}
      }
    );
    const first = Promise.withResolvers<Page>();
    const apps = (start: number, end: number) =>
      Array.from({ length: end - start + 1 }, (_, index) => app(`app-${start + index}`, `App ${start + index}`));
    const initialApps = apps(1, 24);
    const firstCursor = cursor('app-24', 'App 24');
    const secondCursor = cursor('app-48', 'App 48');
    const nextPage = {
      apps: apps(25, 48),
      totalCount: null,
      nextCursor: secondCursor,
    };
    fetchPage.mockReturnValueOnce(first.promise);
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const moreButton = () => [...container.querySelectorAll('button')].find(node => node.textContent === '앱 더 보기');
    try {
      await act(async () =>
        root.render(
          <AppsClient
            initialSearchTerm=""
            initialApps={initialApps}
            initialTotalCount={49}
            initialNextCursor={firstCursor}
          />
        )
      );
      expect(fetchPage).not.toHaveBeenCalled();
      await act(async () => window.dispatchEvent(new Event('scroll')));
      expect(fetchPage).not.toHaveBeenCalled();
      expect(moreButton()).toBeDefined();
      await act(async () => {
        moreButton()!.click();
        moreButton()?.click();
      });
      expect(fetchPage).toHaveBeenLastCalledWith(client, {
        after: firstCursor,
        searchTerm: '',
      });
      expect(container.querySelector('button')?.disabled).toBe(true);
      await act(async () => window.dispatchEvent(new Event('scroll')));
      await act(async () => {
        if (outcome === 'failure') first.reject(new Error('next page failed'));
        else first.resolve(nextPage);
      });
      expect(fetchPage).toHaveBeenCalledOnce();
      if (outcome === 'failure') {
        expect(container.querySelectorAll('h2')).toHaveLength(24);
        expect(container.textContent).toContain(LOAD_MORE_FAILED);
        expect(container.textContent).not.toContain('next page failed');
        fetchPage.mockResolvedValueOnce(nextPage);
        await act(async () => container.querySelector('button')!.click());
        expect(fetchPage).toHaveBeenCalledTimes(2);
        expect(fetchPage).toHaveBeenLastCalledWith(client, {
          after: firstCursor,
          searchTerm: '',
        });
        expect(container.textContent).not.toContain(LOAD_MORE_FAILED);
      }
      expect(container.querySelectorAll('h2')).toHaveLength(48);
      expect(container.textContent).toContain('App 25');
      expect(container.textContent).toContain('총 49개 결과');
      expect(moreButton()).toBeDefined();
      fetchPage.mockResolvedValueOnce({
        apps: [app('app-24', 'Renamed app 24'), ...apps(49, 49)],
        totalCount: 49,
        nextCursor: null,
      });
      await act(async () => moreButton()!.click());
      expect(fetchPage).toHaveBeenLastCalledWith(client, {
        after: secondCursor,
        searchTerm: '',
      });
      expect(container.querySelectorAll('h2')).toHaveLength(49);
      expect(moreButton()).toBeUndefined();
      expect(container.textContent).toContain('모든 앱을 불러왔습니다.');
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
      vi.clearAllMocks();
    }
  }
);

test('clearing a pending search restores the catalog and ignores its late response', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const initialApps = [
    {
      id: 'catalog',
      name: 'Catalog app',
      description: null,
      iconUrl: null,
      tier: 0,
    },
  ];
  const { promise, resolve: completeSearch } = Promise.withResolvers<Page>();
  fetchPage.mockReturnValueOnce(promise);

  try {
    await act(async () => {
      root.render(
        <AppsClient initialSearchTerm="" initialApps={initialApps} initialTotalCount={1} initialNextCursor={null} />
      );
    });
    const input = container.querySelector('input')!;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- the native setter is called with call(input) below.
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const changeSearch = async (value: string) => {
      await act(async () => {
        setValue.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
    };

    await changeSearch('late');
    expect(fetchPage).toHaveBeenCalledOnce();
    await changeSearch('');
    await act(async () => {
      completeSearch({
        apps: [app('late', 'Late search app')],
        totalCount: 1,
        nextCursor: null,
      });
    });
    expect(container.querySelector('h2')?.textContent).toBe('Catalog app');
    expect(container.textContent).not.toContain('Late search app');
  } finally {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  }
});

test.each([
  'success',
  'empty',
  'failure',
  'change-success',
  'change-failure',
  'clear-success',
  'clear-failure',
] as const)('첫 검색 실패 후 같은 검색어를 재시도한다: %s', async outcome => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fetchPage.mockReset();
  const page = (id: string): Page => ({
    apps: [app(id)],
    totalCount: 1,
    nextCursor: null,
  });
  const retry = Promise.withResolvers<Page>();
  fetchPage
    .mockRejectedValueOnce(new Error('first failure'))
    .mockReturnValueOnce(retry.promise)
    .mockResolvedValueOnce(page('new result'));
  const initialApps = [
    {
      id: 'catalog',
      name: 'Catalog app',
      description: null,
      iconUrl: null,
      tier: 0,
    },
  ];
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <AppsClient initialSearchTerm="" initialApps={initialApps} initialTotalCount={1} initialNextCursor={null} />
      )
    );
    const input = container.querySelector('input')!;
    const search = async (value: string) => {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => vi.advanceTimersByTimeAsync(250));
    };
    await search('  retry  ');
    expect(container.textContent).toContain(SEARCH_FAILED);
    expect(container.textContent).not.toContain('first failure');
    expect(container.textContent).not.toContain('검색 결과가 없습니다.');
    const button = [...container.querySelectorAll('button')].find(node => node.textContent === '다시 시도');
    expect(button).toBeDefined();
    await act(async () => {
      button!.click();
      button!.click();
    });
    expect(button!.disabled).toBe(true);
    expect(input.value).toBe('  retry  ');
    expect(fetchPage.mock.calls).toEqual([
      [client, { searchTerm: 'retry' }],
      [client, { searchTerm: 'retry' }],
    ]);
    expect(container.textContent).toContain('검색 결과를 불러오는 중입니다.');
    await act(async () => button!.click());
    expect(fetchPage).toHaveBeenCalledTimes(2);

    if (outcome.startsWith('change')) await search('new');
    if (outcome.startsWith('clear')) await search('');
    await act(async () => {
      if (outcome.endsWith('failure')) retry.reject(new Error('retry failure'));
      else if (outcome === 'empty') retry.resolve({ apps: [], totalCount: 0, nextCursor: null });
      else retry.resolve(page('retry result'));
    });

    if (outcome.startsWith('change') || outcome.startsWith('clear')) {
      expect(container.querySelector('h2')?.textContent).toBe(
        outcome.startsWith('change') ? 'new result' : 'Catalog app'
      );
      expect(container.textContent).not.toContain('retry result');
      expect(container.textContent).not.toContain(SEARCH_FAILED);
    } else if (outcome === 'failure') {
      expect(container.textContent).toContain(SEARCH_FAILED);
      expect(container.textContent).not.toContain('retry failure');
      expect(container.querySelector('button')?.disabled).toBe(false);
    } else if (outcome === 'empty') {
      expect(container.textContent).toContain('검색 결과가 없습니다.');
      expect(container.querySelector('button')).toBeNull();
    } else {
      expect(container.querySelector('h2')?.textContent).toBe('retry result');
      expect(container.textContent).not.toContain(SEARCH_FAILED);
      expect(container.querySelector('button')).toBeNull();
    }
    expect(container.textContent).not.toContain('검색 결과를 불러오는 중입니다.');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  }
});

test.each(['resolve', 'reject'] as const)(
  '새 검색의 더보기가 이전 요청보다 먼저 시작되고 이전 %s가 현재 요청을 해제하지 않는다',
  async outcome => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    fetchPage.mockReset();
    let intersect = () => {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: IntersectionObserverCallback) {
          intersect = () =>
            callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
        }
        observe() {
          intersect();
        }
        disconnect() {
          intersect = () => {};
        }
      }
    );
    const page = (id: string, hasMore = true): Page => ({
      apps: [app(id)],
      totalCount: 90,
      nextCursor: hasMore ? cursor(id) : null,
    });
    const previous = Promise.withResolvers<Page>();
    const current = Promise.withResolvers<Page>();
    fetchPage
      .mockReturnValueOnce(previous.promise)
      .mockResolvedValueOnce(page('search-first'))
      .mockReturnValueOnce(current.promise)
      .mockResolvedValueOnce(page('search-last', false));
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const initialApps = [
      {
        id: 'catalog',
        name: 'Catalog app',
        description: null,
        iconUrl: null,
        tier: 0,
      },
    ];
    const scrollAndIntersect = () => {
      window.dispatchEvent(new Event('scroll'));
      intersect();
    };
    try {
      await act(async () =>
        root.render(
          <AppsClient
            initialSearchTerm=""
            initialApps={initialApps}
            initialTotalCount={90}
            initialNextCursor={cursor('catalog', 'Catalog app')}
          />
        )
      );
      await act(async () => scrollAndIntersect());
      expect(fetchPage).toHaveBeenLastCalledWith(client, {
        after: cursor('catalog', 'Catalog app'),
        searchTerm: '',
      });
      const catalogIntersection = intersect;
      const input = container.querySelector('input')!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'search');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => vi.advanceTimersByTimeAsync(250));
      expect(container.querySelector('h2')?.textContent).toBe('search-first');
      expect(container.textContent).not.toContain('다음 앱 목록을 불러오는 중입니다.');
      await act(async () => {
        window.dispatchEvent(new Event('scroll'));
        catalogIntersection();
      });
      expect(fetchPage).toHaveBeenCalledTimes(2);
      await act(async () => scrollAndIntersect());
      expect(fetchPage.mock.calls).toEqual([
        [client, { after: cursor('catalog', 'Catalog app'), searchTerm: '' }],
        [client, { searchTerm: 'search' }],
        [client, { after: cursor('search-first'), searchTerm: 'search' }],
      ]);
      expect(container.textContent).toContain('다음 앱 목록을 불러오는 중입니다.');
      await act(async () => {
        if (outcome === 'resolve') previous.resolve(page('stale'));
        else previous.reject(new Error('stale failure'));
      });
      expect(container.textContent).toContain('다음 앱 목록을 불러오는 중입니다.');
      expect(container.textContent).not.toContain('stale');
      await act(async () => {
        scrollAndIntersect();
        scrollAndIntersect();
      });
      expect(fetchPage).toHaveBeenCalledTimes(3);
      await act(async () => current.resolve(page('search-second')));
      expect([...container.querySelectorAll('h2')].map(node => node.textContent)).toEqual([
        'search-first',
        'search-second',
      ]);
      await act(async () => scrollAndIntersect());
      expect(fetchPage).toHaveBeenLastCalledWith(client, {
        after: cursor('search-second'),
        searchTerm: 'search',
      });
      expect([...container.querySelectorAll('h2')].map(node => node.textContent)).toEqual([
        'search-first',
        'search-second',
        'search-last',
      ]);
      expect(container.textContent).toContain('모든 앱을 불러왔습니다.');
      await act(async () => scrollAndIntersect());
      expect(fetchPage).toHaveBeenCalledTimes(4);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.useRealTimers();
      vi.unstubAllGlobals();
      vi.clearAllMocks();
    }
  }
);

test.each(['clear', 'props'] as const)('%s 뒤 새 목록의 더보기 오류를 재시도한다', async transition => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fetchPage.mockReset();
  let intersect = () => {};
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: IntersectionObserverCallback) {
        intersect = () =>
          callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
      }
      observe() {
        intersect();
      }
      disconnect() {
        intersect = () => {};
      }
    }
  );
  const previous = Promise.withResolvers<Page>();
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const initialApps = [app('catalog')];
  const scrollAndIntersect = () => {
    window.dispatchEvent(new Event('scroll'));
    intersect();
  };
  const search = async (value: string) => {
    await act(async () => {
      const input = container.querySelector('input')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => vi.advanceTimersByTimeAsync(250));
  };
  fetchPage
    .mockReturnValueOnce(previous.promise)
    .mockRejectedValueOnce(new Error('retry me'))
    .mockResolvedValueOnce({
      apps: [app('last')],
      totalCount: 25,
      nextCursor: null,
    });
  try {
    await act(async () =>
      root.render(
        <AppsClient
          initialSearchTerm=""
          initialApps={initialApps}
          initialTotalCount={48}
          initialNextCursor={cursor('catalog')}
        />
      )
    );
    if (transition === 'clear') {
      // 첫 검색은 진행 중으로 두고, 검색 지우기로 catalog snapshot을 복원한다.
      await search('pending');
      await search('');
    } else {
      await act(async () => scrollAndIntersect());
      await act(async () =>
        root.render(
          <AppsClient
            initialSearchTerm=""
            initialApps={[app('replacement')]}
            initialTotalCount={48}
            initialNextCursor={cursor('replacement')}
          />
        )
      );
    }
    await act(async () => scrollAndIntersect());
    expect(container.textContent).toContain(LOAD_MORE_FAILED);
    expect(container.textContent).not.toContain('retry me');
    expect(container.textContent).not.toContain('다음 앱 목록을 불러오는 중입니다.');
    await act(async () => previous.resolve({ apps: [], totalCount: 0, nextCursor: null }));
    expect(container.textContent).toContain(LOAD_MORE_FAILED);
    await act(async () => container.querySelector('button')!.click());
    const after = cursor(transition === 'clear' ? 'catalog' : 'replacement');
    expect(fetchPage.mock.calls.slice(-2)).toEqual([
      [client, { after, searchTerm: '' }],
      [client, { after, searchTerm: '' }],
    ]);
    expect([...container.querySelectorAll('h2')].map(node => node.textContent)).toEqual([
      transition === 'clear' ? 'catalog' : 'replacement',
      'last',
    ]);
    expect(container.textContent).not.toContain(LOAD_MORE_FAILED);
    expect(container.textContent).toContain('모든 앱을 불러왔습니다.');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  }
});

test('restores a shared search from history and discards an uncommitted edit and a late response', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fetchPage.mockReset();
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const initialTerm = '파란 노트 (베타)';
  const sharedUrl = '/apps?q=%ED%8C%8C%EB%9E%80+%EB%85%B8%ED%8A%B8+%28%EB%B2%A0%ED%83%80%29';
  const late = Promise.withResolvers<Page>();
  fetchPage.mockReturnValueOnce(late.promise);
  window.history.replaceState(null, '', sharedUrl);
  try {
    await act(async () =>
      root.render(
        <AppsClient
          initialSearchTerm={initialTerm}
          initialApps={[app('shared', 'Shared result')]}
          initialTotalCount={1}
          initialNextCursor={null}
        />
      )
    );
    const input = container.querySelector('input')!;
    expect(input.value).toBe(initialTerm);
    expect(container.querySelector('h2')?.textContent).toBe('Shared result');
    expect(fetchPage).not.toHaveBeenCalled();

    const edit = async (value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await edit('초록 캘린더');
    await act(async () => vi.advanceTimersByTimeAsync(250));
    expect(window.location.search).toBe('?q=%EC%B4%88%EB%A1%9D+%EC%BA%98%EB%A6%B0%EB%8D%94');
    expect(fetchPage).toHaveBeenCalledExactlyOnceWith(client, { searchTerm: '초록 캘린더' });

    await edit('abandoned draft');
    await act(async () => {
      window.history.replaceState(null, '', sharedUrl);
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await act(async () => {
      late.resolve({ apps: [app('late', 'Late result')], totalCount: 1, nextCursor: null });
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(window.location.pathname + window.location.search).toBe(sharedUrl);
    expect(input.value).toBe(initialTerm);
    expect(container.querySelector('h2')?.textContent).toBe('Shared result');
    expect(fetchPage).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  }
});

test('keeps an edit made while the router is applying the previous committed search', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fetchPage.mockReset();
  fetchPage.mockResolvedValue({ apps: [], totalCount: 0, nextCursor: null });
  // Next updates browser history synchronously and observes the new query in a transition.
  observeHistoryImmediately = false;
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<AppsClient initialSearchTerm="" initialApps={[]} initialTotalCount={0} initialNextCursor={null} />)
    );
    const input = container.querySelector('input')!;
    const edit = async (value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await edit('first');
    await act(async () => vi.advanceTimersByTimeAsync(250));
    expect(window.location.search).toBe('?q=first');
    await edit('first draft');
    observeHistoryImmediately = true;
    await act(async () => window.dispatchEvent(new Event('search-params-changed')));
    expect(input.value).toBe('first draft');
    await act(async () => vi.advanceTimersByTimeAsync(250));
    expect(window.location.search).toBe('?q=first+draft');
    expect(fetchPage).toHaveBeenLastCalledWith(client, { searchTerm: 'first draft' });
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  }
});

test('한글 조합을 끝내지 않아도 입력을 멈추면 검색하고, 뒤로 가기로 되돌린 조합은 되살리지 않는다', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fetchPage.mockReset();
  fetchPage.mockResolvedValue({ apps: [], totalCount: 0, nextCursor: null });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<AppsClient initialSearchTerm="" initialApps={[]} initialTotalCount={0} initialNextCursor={null} />)
    );
    const input = container.querySelector('input')!;
    const type = (value: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
    };

    await act(async () => {
      input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      type('파');
    });
    await act(async () => vi.advanceTimersByTimeAsync(200));
    expect(fetchPage).not.toHaveBeenCalled();
    await act(async () => type('파란'));
    await act(async () => vi.advanceTimersByTimeAsync(250));
    expect(input.value).toBe('파란');
    expect(new URLSearchParams(window.location.search).get('q')).toBe('파란');
    expect(fetchPage).toHaveBeenCalledExactlyOnceWith(client, { searchTerm: '파란' });

    await act(async () => {
      input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '파란' }));
    });
    await act(async () => vi.advanceTimersByTimeAsync(250));
    expect(fetchPage).toHaveBeenCalledOnce();

    await act(async () => {
      input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      type('초');
      window.history.replaceState(null, '', '/apps');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(input.value).toBe('');
    await act(async () => {
      type('옛 조합');
      input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '옛 조합' }));
    });
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(window.location.search).toBe('');
    expect(fetchPage).toHaveBeenCalledOnce();

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'new result');
      input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: false }));
      await vi.advanceTimersByTimeAsync(250);
    });
    await act(async () => vi.advanceTimersByTimeAsync(250));
    expect(new URLSearchParams(window.location.search).get('q')).toBe('new result');
    expect(fetchPage).toHaveBeenLastCalledWith(client, { searchTerm: 'new result' });
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  }
});

test('한 검색어를 조합하다 멈춘 중간 글자는 뒤로 가기 단계로 남지 않고, 다음 검색어는 따로 남는다', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fetchPage.mockReset();
  fetchPage.mockResolvedValue({ apps: [], totalCount: 0, nextCursor: null });
  const visited = [''];
  const readTerm = () => new URLSearchParams(window.location.search).get('q') ?? '';
  const replaceState = window.history.replaceState.bind(window.history);
  vi.spyOn(window.history, 'pushState').mockImplementation((...args) => {
    History.prototype.pushState.apply(window.history, args);
    visited.push(readTerm());
    window.dispatchEvent(new Event('search-params-changed'));
  });
  vi.spyOn(window.history, 'replaceState').mockImplementation((...args) => {
    replaceState(...args);
    visited.splice(-1, 1, readTerm());
    window.dispatchEvent(new Event('search-params-changed'));
  });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<AppsClient initialSearchTerm="" initialApps={[]} initialTotalCount={0} initialNextCursor={null} />)
    );
    const input = container.querySelector('input')!;
    const dispatchComposition = (type: string) =>
      input.dispatchEvent(new CompositionEvent(type, { bubbles: true, data: '' }));
    const type = (value: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
    };
    const pause = () => act(async () => vi.advanceTimersByTimeAsync(250));

    await act(async () => {
      dispatchComposition('compositionstart');
      type('토');
    });
    await pause();
    await act(async () => {
      dispatchComposition('compositionend');
      dispatchComposition('compositionstart');
      type('토스');
    });
    await pause();
    expect(input.value).toBe('토스');
    expect(visited).toEqual(['', '토스']);

    await act(async () => dispatchComposition('compositionend'));
    await pause();
    await act(async () => {
      dispatchComposition('compositionstart');
      type('토스 뱅');
    });
    await pause();
    await act(async () => type('토스 뱅크'));
    await pause();
    expect(visited).toEqual(['', '토스', '토스 뱅크']);
    expect(fetchPage).toHaveBeenLastCalledWith(client, { searchTerm: '토스 뱅크' });
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  }
});

test('검색어를 지운 뒤 전체 목록 조회가 실패하면 다시 시도로 빈 검색어를 다시 조회한다', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fetchPage.mockReset();
  fetchPage
    .mockRejectedValueOnce(new Error('catalog failure'))
    .mockResolvedValueOnce({ apps: [app('catalog', 'Catalog app')], totalCount: 1, nextCursor: null });
  window.history.replaceState(null, '', '/apps?q=foo');
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <AppsClient
          initialSearchTerm="foo"
          initialApps={[app('foo', 'Foo app')]}
          initialTotalCount={1}
          initialNextCursor={null}
        />
      )
    );
    const input = container.querySelector('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => vi.advanceTimersByTimeAsync(250));
    expect(container.textContent).toContain(SEARCH_FAILED);

    const button = [...container.querySelectorAll('button')].find(node => node.textContent === '다시 시도')!;
    expect(button.disabled).toBe(false);
    await act(async () => button.click());
    expect(fetchPage.mock.calls).toEqual([
      [client, { searchTerm: '' }],
      [client, { searchTerm: '' }],
    ]);
    expect(container.querySelector('h2')?.textContent).toBe('Catalog app');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  }
});

test('티어 필터는 검색어를 유지한 링크로 바뀌고, 고른 필터로 검색한다', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fetchPage.mockReset();
  fetchPage.mockResolvedValue({ apps: [app('pending', 'Pending app')], totalCount: 1, nextCursor: null });
  window.history.replaceState(null, '', '/apps?tier=pending');
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const filters = () =>
    [...container.querySelectorAll<HTMLAnchorElement>('nav[aria-label="티어"] a')].map(link => [
      link.textContent,
      link.getAttribute('href'),
      link.getAttribute('aria-current'),
    ]);
  try {
    await act(async () =>
      root.render(
        <AppsClient
          tier={null}
          initialSearchTerm=""
          initialApps={[app('pending', 'Pending app')]}
          initialTotalCount={1}
          initialNextCursor={null}
        />
      )
    );
    expect(filters()).toEqual([
      ['전체', '/apps', null],
      ['1티어', '/apps?tier=1', null],
      ['2티어', '/apps?tier=2', null],
      ['3티어', '/apps?tier=3', null],
      ['티어 없음', '/apps?tier=0', null],
      ['검토 전', '/apps?tier=pending', 'page'],
    ]);
    expect(container.textContent).toContain('검토 전');

    const input = container.querySelector('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'foo');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => vi.advanceTimersByTimeAsync(250));
    expect(window.location.search).toBe('?tier=pending&q=foo');
    expect(fetchPage).toHaveBeenLastCalledWith(client, { searchTerm: 'foo', tier: null });
    expect(filters()[4]).toEqual(['티어 없음', '/apps?q=foo&tier=0', null]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  }
});

test('입력한 검색어가 적용되기 전에 티어를 골라도 검색어를 유지한다', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <AppsClient initialSearchTerm="" initialApps={[app('one')]} initialTotalCount={1} initialNextCursor={null} />
      )
    );
    const input = container.querySelector('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '캘린더');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const tabs = [...container.querySelectorAll('nav[aria-label="티어"] a')];
    expect(tabs.length).toBeGreaterThan(1);
    for (const tab of tabs) {
      expect(new URL(tab.getAttribute('href')!, 'https://tier.darun.io').search).toContain(
        encodeURIComponent('캘린더')
      );
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
