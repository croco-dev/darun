// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { AppListItem, fetchAppsPage } from './apps/app-list';
import HomeAppsClient from './HomeAppsClient';

const { fetchPage } = vi.hoisted(() => ({ fetchPage: vi.fn() }));
vi.mock('@/utils/supabase/client', () => ({ createClient: () => ({}) }));
vi.mock('./apps/app-list', async importOriginal => ({
  ...(await importOriginal<typeof import('./apps/app-list')>()),
  fetchAppsPage: fetchPage,
}));

it('distinguishes initial failure from empty and retries page one', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  fetchPage.mockResolvedValue({ apps: [], totalCount: 0, nextCursor: null });
  try {
    await act(async () =>
      root.render(
        <HomeAppsClient initialApps={[]} initialTotalCount={0} initialNextCursor={null} initialError tier={0} />
      )
    );
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(container.textContent).not.toContain('아직 없습니다');
    await act(async () => container.querySelector('button')!.click());
    expect(fetchPage).toHaveBeenCalledWith({}, { after: null, tier: 0 });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).toContain('아직 없습니다');
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

it.each(['resolve', 'reject'] as const)(
  '이전 snapshot 요청이 %s되어도 새 요청의 진행 상태와 중복 방어를 유지한다',
  async outcome => {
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
        observe() {}
        disconnect() {}
      }
    );
    const app = (id: string): AppListItem => ({
      id,
      name: id,
      description: null,
      iconUrl: null,
      tier: 1,
    });
    const page = (id: string, hasNextPage = true): Awaited<ReturnType<typeof fetchAppsPage>> => ({
      apps: [app(id)],
      totalCount: 4,
      nextCursor: hasNextPage ? { id, name: id } : null,
    });
    const previous = Promise.withResolvers<ReturnType<typeof page>>();
    const current = Promise.withResolvers<ReturnType<typeof page>>();
    fetchPage
      .mockReturnValueOnce(previous.promise)
      .mockReturnValueOnce(current.promise)
      .mockResolvedValueOnce(page('third', false));
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const render = async (id: string) => {
      await act(async () =>
        root.render(
          <HomeAppsClient initialApps={[app(id)]} initialTotalCount={4} initialNextCursor={{ id, name: id }} tier={1} />
        )
      );
    };
    const button = () => container.querySelector('button')!;
    const scrollAndIntersect = () => {
      window.dispatchEvent(new Event('scroll'));
      intersect();
    };

    try {
      await render('previous-first');
      await act(async () => button().click());
      await render('current-first');
      await act(async () => button().click());
      expect(button().disabled).toBe(true);

      await act(async () => {
        if (outcome === 'resolve') previous.resolve(page('stale'));
        else previous.reject(new Error('previous request failed'));
      });
      expect(button().disabled).toBe(true);
      expect(container.textContent).toContain('다음 앱 목록을 불러오는 중입니다.');
      expect(container.textContent).not.toContain('다시 시도');
      await act(async () => {
        button().click();
        scrollAndIntersect();
        scrollAndIntersect();
      });
      expect(fetchPage.mock.calls.map(([, args]) => args)).toEqual([
        { after: { id: 'previous-first', name: 'previous-first' }, tier: 1 },
        { after: { id: 'current-first', name: 'current-first' }, tier: 1 },
      ]);

      await act(async () => current.resolve({ ...page('current-second'), totalCount: null }));
      expect([...container.querySelectorAll('h2')].map(node => node.textContent)).toEqual([
        'current-first',
        'current-second',
      ]);
      expect(button().disabled).toBe(false);
      expect(container.textContent).toContain('총 4개');
      await act(async () => scrollAndIntersect());
      expect(fetchPage).toHaveBeenLastCalledWith(
        {},
        { after: { id: 'current-second', name: 'current-second' }, tier: 1 }
      );
      expect([...container.querySelectorAll('h2')].map(node => node.textContent)).toEqual([
        'current-first',
        'current-second',
        'third',
      ]);
      expect(container.textContent).toContain('모든 앱을 불러왔습니다.');
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
      vi.clearAllMocks();
    }
  }
);

it('앱 상세에서 랭킹으로 돌아오면 보던 앱이 있는 구간까지 보던 자리에 복원한다', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
  const scrollBy = vi.fn();
  vi.stubGlobal('scrollBy', scrollBy);
  const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 5000, 500, 80));
  const catalog = Array.from({ length: 72 }, (_, index) => ({
    id: `app-${index + 1}`,
    name: `App ${index + 1}`,
    description: null,
    iconUrl: null,
    tier: 2,
  }));
  const page = (start: number) => ({
    apps: catalog.slice(start, start + 24),
    totalCount: 72,
    nextCursor: start + 24 < 72 ? { id: `app-${start + 24}`, name: `App ${start + 24}` } : null,
  });
  fetchPage.mockReset();
  fetchPage.mockImplementation(async (_, { after }) => page(Number(after.id.replace('app-', ''))));
  const mount = async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const first = page(0);
    await act(async () =>
      root.render(
        <HomeAppsClient initialApps={first.apps} initialTotalCount={72} initialNextCursor={first.nextCursor} tier={2} />
      )
    );
    return {
      container,
      unmount: async () => {
        await act(async () => root.unmount());
        container.remove();
      },
    };
  };
  window.history.replaceState(null, '', '/?tier=2');
  try {
    const list = await mount();
    await act(async () => list.container.querySelector('button')!.click());
    const link = list.container.querySelector<HTMLAnchorElement>('a[href="/apps/app-40"]')!;
    link.getBoundingClientRect = () => new DOMRect(0, 200, 500, 80);
    link.addEventListener('click', event => event.preventDefault());
    await act(async () => link.click());
    await list.unmount();

    const restored = await mount();
    expect(restored.container.querySelectorAll('h2')).toHaveLength(48);
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 4800, behavior: 'instant' });
    await restored.unmount();

    window.history.pushState(null, '', '/?tier=2');
    const reopened = await mount();
    expect(reopened.container.querySelectorAll('h2')).toHaveLength(24);
    await reopened.unmount();
  } finally {
    rect.mockRestore();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    window.sessionStorage.clear();
  }
});
