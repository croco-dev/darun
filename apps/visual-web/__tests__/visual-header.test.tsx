// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { VisualLayout, getRetainedNavHref } from '../app/VisualLayout';
import { clearSessionJson } from '../features/layout/sessionJson';
import { VISUAL_NAV_AVAILABILITY_PATH } from '../features/layout/visualNavAvailability';

let pathname = '/flows/flow-1';
const push = vi.fn();

vi.mock('@darun/utils-router', () => ({
  Link: ({
    href,
    children,
    prefetch: _prefetch,
    ...props
  }: {
    href: string;
    children: ReactNode;
    prefetch?: boolean;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push }),
}));

type Availability = { emptyTabs: string[] } | 'error' | 'pending';

const fetchMock = vi.fn<typeof fetch>();
afterEach(() => {
  cleanup();
  clearSessionJson();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  push.mockReset();
  pathname = '/flows/flow-1';
});

function renderLayout(availability: Availability = 'pending') {
  fetchMock.mockImplementation(() => {
    if (availability === 'pending') return new Promise<Response>(() => {});
    if (availability === 'error') return Promise.resolve(Response.json({ error: 'unavailable' }, { status: 503 }));
    return Promise.resolve(Response.json(availability));
  });
  vi.stubGlobal('fetch', fetchMock);
  return render(<VisualLayout>본문</VisualLayout>);
}

const tabLabels = () =>
  within(screen.getByRole('navigation', { name: 'Visual 탐색' }))
    .getAllByRole('link')
    .map(link => link.textContent);

it('lists the account saves page in the main navigation without carrying explorer filters', () => {
  renderLayout();
  const saves = screen.getByRole('link', { name: '저장함' });
  expect(saves.getAttribute('href')).toBe('/saves');
  expect(getRetainedNavHref('/saves', '/', new URLSearchParams('q=결제&platform=IOS'))).toBe('/saves');
  expect(screen.queryByRole('link', { name: '계정에 저장한 화면' })).toBeNull();
});

it('keeps the mobile header to one row and opens the search only on request', () => {
  renderLayout();
  const toggle = screen.getByRole('button', { name: '플로우 검색' });
  const form = document.getElementById('visual-header-search-form')!;
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(form.className).toContain('hidden');

  fireEvent.click(toggle);
  expect(screen.getByRole('button', { name: '검색 닫기' }).getAttribute('aria-expanded')).toBe('true');
  expect(form.className).not.toMatch(/(^|\s)hidden(\s|$)/);
  expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: '플로우 검색' }));

  fireEvent.keyDown(form, { key: 'Escape' });
  expect(form.className).toContain('hidden');
  expect(document.activeElement).toBe(screen.getByRole('button', { name: '플로우 검색' }));
});

it('opens and focuses the collapsed search with the keyboard shortcut', () => {
  renderLayout();
  act(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }));
  });
  expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: '플로우 검색' }));

  const input = screen.getByRole('searchbox', { name: '플로우 검색' }) as HTMLInputElement;
  input.value = '결제';
  fireEvent.submit(input.form!);
  expect(push).toHaveBeenCalledWith('/flows?q=%EA%B2%B0%EC%A0%9C');
});

it('hides the tabs whose lists have nothing published, except the tab being viewed', async () => {
  pathname = '/guides';
  renderLayout({ emptyTabs: ['/flows', '/comparisons', '/guides'] });
  await waitFor(() => expect(tabLabels()).toEqual(['화면', '앱', '자료집', '라이팅 사례', '컬렉션', '저장함']));
});

it('keeps tabs with published items', async () => {
  pathname = '/';
  renderLayout({ emptyTabs: ['/comparisons'] });
  await waitFor(() =>
    expect(tabLabels()).toEqual(['화면', '앱', '플로우', '자료집', '라이팅 사례', '컬렉션', '저장함'])
  );
});

it('reads tab availability from the cached visual route once, not from GraphQL', async () => {
  pathname = '/';
  renderLayout({ emptyTabs: ['/comparisons'] });
  await waitFor(() => expect(tabLabels()).not.toContain('화면 비교'));
  cleanup();
  render(<VisualLayout>다른 본문</VisualLayout>);
  expect(tabLabels()).not.toContain('화면 비교');
  expect(fetchMock.mock.calls).toEqual([[VISUAL_NAV_AVAILABILITY_PATH]]);
});

it.each(['pending', 'error'] as const)('keeps every tab while availability is %s', async availability => {
  pathname = '/';
  renderLayout(availability);
  await act(async () => {});
  expect(fetchMock).toHaveBeenCalledWith(VISUAL_NAV_AVAILABILITY_PATH);
  expect(tabLabels()).toEqual(['화면', '앱', '플로우', '화면 비교', '자료집', '라이팅 사례', '컬렉션', '저장함']);
});

it('keeps every tab when the availability request itself fails', async () => {
  pathname = '/';
  fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
  vi.stubGlobal('fetch', fetchMock);
  render(<VisualLayout>본문</VisualLayout>);
  await act(async () => {});
  expect(tabLabels()).toEqual(['화면', '앱', '플로우', '화면 비교', '자료집', '라이팅 사례', '컬렉션', '저장함']);
});

it('fades each edge of the tab row only while more tabs are hidden past it', async () => {
  const sizes = { scrollWidth: 600, clientWidth: 300 };
  for (const [name, value] of Object.entries(sizes)) {
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: () => value });
  }
  try {
    pathname = '/';
    renderLayout();
    const nav = screen.getByRole('navigation', { name: 'Visual 탐색' });
    const fade = (edge: 'left' | 'right') => nav.parentElement?.querySelector(`[data-nav-fade="${edge}"]`);
    const scrollTo = async (left: number) => {
      nav.scrollLeft = left;
      await act(async () => {
        fireEvent.scroll(nav);
      });
    };
    expect(fade('right')?.getAttribute('aria-hidden')).toBe('true');
    expect(fade('left')).toBeNull();

    await scrollTo(150);
    expect(fade('left')?.getAttribute('aria-hidden')).toBe('true');
    expect(fade('right')).toBeTruthy();

    await scrollTo(300);
    expect(fade('left')).toBeTruthy();
    expect(fade('right')).toBeNull();

    await scrollTo(0);
    expect(fade('left')).toBeNull();
    expect(fade('right')).toBeTruthy();
  } finally {
    for (const name of Object.keys(sizes)) Reflect.deleteProperty(HTMLElement.prototype, name);
  }
});

it('keeps the active tab clear of the left fade when it sits left of the scrolled row', () => {
  const offsets = new Map([
    ['화면', 0],
    ['앱', 60],
    ['플로우', 110],
  ]);
  Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
    configurable: true,
    get(this: HTMLElement) {
      return offsets.get(this.textContent ?? '') ?? 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 50 });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 300 });
  const scrollLeft = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft');
  let navScrollLeft = 200;
  Object.defineProperty(Element.prototype, 'scrollLeft', {
    configurable: true,
    get(this: Element) {
      return this.tagName === 'NAV' ? navScrollLeft : 0;
    },
    set(this: Element, value: number) {
      if (this.tagName === 'NAV') navScrollLeft = value;
    },
  });
  try {
    pathname = '/flows';
    renderLayout();
    expect(navScrollLeft).toBe(70);

    cleanup();
    navScrollLeft = 200;
    pathname = '/';
    renderLayout();
    expect(navScrollLeft).toBe(0);
  } finally {
    for (const name of ['offsetLeft', 'offsetWidth', 'clientWidth'])
      Reflect.deleteProperty(HTMLElement.prototype, name);
    if (scrollLeft) Object.defineProperty(Element.prototype, 'scrollLeft', scrollLeft);
  }
});
