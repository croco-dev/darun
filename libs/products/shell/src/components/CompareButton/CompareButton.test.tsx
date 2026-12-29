// @vitest-environment jsdom

import { ToastProvider } from '@darun/ui';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompareButton } from './CompareButton';
import { CompareTray } from './CompareTray';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// Every page of the site renders inside the toast provider, which the short compare button reports to.
const createPageRoot = (element: HTMLElement): Root => {
  const pageRoot = createRoot(element);
  return {
    render: node => pageRoot.render(<ToastProvider closeAriaLabel="알림 닫기">{node}</ToastProvider>),
    unmount: () => pageRoot.unmount(),
  };
};

const store = new Map<string, string>();
Object.defineProperty(window, 'localStorage', {
  value: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  },
});

const { mockTrack, mockPathname } = vi.hoisted(() => ({ mockTrack: vi.fn(), mockPathname: { current: '/ko' } }));
vi.mock('@darun/analytics-client', () => ({
  track: mockTrack,
  AnalyticsEvents: { COMPARE_CTA_CLICKED: 'compare_cta_clicked' },
}));
vi.mock('@apollo/client/react', () => ({
  useQuery: (_: unknown, { variables }: { variables: { slug: string } }) => ({
    data: variables.slug.startsWith('removed')
      ? { productBySlug: null }
      : { productBySlug: { name: `Name of ${variables.slug}`, logoUrl: null } },
  }),
}));
vi.mock('@darun/utils-router', () => ({
  Link: ({
    prefetch: _prefetch,
    onNavigate: _onNavigate,
    ...props
  }: React.ComponentProps<'a'> & { prefetch?: boolean; onNavigate?: () => void }) => <a {...props} />,
  usePathname: () => mockPathname.current,
}));

const messages: Record<string, string> = {
  add: '비교에 담기',
  addNamed: '{name} 비교에 담기',
  added: '비교에 담음',
  addedNamed: '{name} 비교에 담음, 누르면 뺍니다',
  pickAlternative: '대안에서 고르기',
  limit: '비교는 두 서비스까지 담을 수 있습니다.',
  storageError: '저장 실패',
  label: '비교할 서비스',
  remove: '{name} 비교에서 빼기',
  emptySlot: '하나 더 담을 자리',
  compare: '비교하기',
};
vi.mock('next-intl', () => ({
  useLocale: () => 'ko',
  useTranslations: () => (key: string, values?: Record<string, string>) =>
    (messages[key] ?? key).replace('{name}', values?.name ?? ''),
}));

const STORAGE_KEY = 'compare-products';
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  container = document.body.appendChild(document.createElement('div'));
  root = createPageRoot(container);
  localStorage.clear();
  mockTrack.mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  document.documentElement.removeAttribute('style');
});

const render = (node: React.ReactNode) => act(() => root.render(node));
const addButton = (slug: string) =>
  container.querySelector<HTMLButtonElement>(`[data-slug="${slug}"] [data-testid="compare-button"]`)!;
const click = (element: HTMLElement | null | undefined) => act(() => element?.click());
const tray = () => container.querySelector<HTMLElement>('aside[aria-label="비교할 서비스"]');

function Page({ slugs }: { slugs: string[] }) {
  return (
    <>
      {slugs.map(slug => (
        <div key={slug} data-slug={slug}>
          <CompareButton slug={slug} name={`Name of ${slug}`} source="search" />
        </div>
      ))}
      <CompareTray compareHash="#compare-field-feature-history" />
    </>
  );
}

describe('adding services to compare', () => {
  it('keeps two added services in the tray without opening the comparison', () => {
    const navigate = vi.spyOn(window.history, 'pushState');
    render(<Page slugs={['paper', 'notes']} />);
    expect(tray()).toBeNull();

    click(addButton('paper'));
    click(addButton('notes'));

    expect(stored()).toEqual(['paper', 'notes']);
    expect(addButton('paper').textContent).toBe('비교에 담음');
    expect(window.location.pathname).toBe('/');
    expect(navigate).not.toHaveBeenCalled();
    const compare = tray()?.querySelector('a');
    expect(compare?.textContent).toBe('비교하기');
    expect(compare?.getAttribute('href')).toBe('/ko/compare/paper/notes#compare-field-feature-history');
    expect(mockTrack.mock.calls.map(([, payload]) => payload.action)).toEqual(['add', 'add']);
    expect(mockTrack).toHaveBeenLastCalledWith('compare_cta_clicked', {
      productSlug: 'notes',
      action: 'add',
      source: 'search',
      compareCount: 2,
    });
  });

  it('names the service and says whether it is already added', () => {
    render(<Page slugs={['paper']} />);
    const button = addButton('paper');
    expect(button.textContent).toBe('비교에 담기');
    expect(button.getAttribute('aria-label')).toBe('Name of paper 비교에 담기');

    click(button);

    expect(button.textContent).toBe('비교에 담음');
    expect(button.getAttribute('aria-label')).toBe('Name of paper 비교에 담음, 누르면 뺍니다');
  });

  it('removes a service when it is pressed again', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(['paper']));
    render(<Page slugs={['paper']} />);

    click(addButton('paper'));

    expect(stored()).toEqual([]);
    expect(addButton('paper').textContent).toBe('비교에 담기');
    expect(mockTrack).toHaveBeenCalledWith('compare_cta_clicked', {
      productSlug: 'paper',
      action: 'remove',
      source: 'search',
      compareCount: 0,
    });
  });

  it('keeps the two chosen services and explains the limit when a third is added', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(['paper', 'notes']));
    render(<Page slugs={['third']} />);

    click(addButton('third'));

    expect(stored()).toEqual(['paper', 'notes']);
    expect(container.querySelector('[data-slug="third"] [role="status"]')?.textContent).toContain('두 서비스까지');
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it.each([
    [
      'the tray',
      () => click(tray()!.querySelector<HTMLButtonElement>('button[aria-label="Name of paper 비교에서 빼기"]')),
    ],
    [
      'another tab',
      () =>
        act(() => {
          localStorage.removeItem(STORAGE_KEY);
          window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
        }),
    ],
  ])('withdraws the limit notice once %s makes room, and does not bring it back', (_where, makeRoom) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(['paper', 'notes']));
    render(<Page slugs={['third', 'paper', 'notes']} />);
    const notice = () => container.querySelector('[data-slug="third"] [role="status"]');
    click(addButton('third'));
    expect(notice()).not.toBeNull();

    makeRoom();
    expect(notice()).toBeNull();

    for (const slug of ['paper', 'notes']) if (!stored()?.includes(slug)) click(addButton(slug));
    expect(stored()).toHaveLength(2);
    expect(notice()).toBeNull();
  });

  it('leaves the list unchanged and says so when the browser refuses the write', () => {
    render(<Page slugs={['paper']} />);
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      click(addButton('paper'));
    } finally {
      write.mockRestore();
    }
    expect(stored()).toBeNull();
    expect(container.querySelector('[role="status"]')?.textContent).toBe('저장 실패');
    expect(mockTrack).not.toHaveBeenCalled();
  });
});

describe('compare tray', () => {
  it('leads from one added service to its alternatives instead of a comparison', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(['paper']));
    render(<CompareTray />);

    const items = tray()!.querySelectorAll('li');
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain('Name of paper');
    expect(container.querySelectorAll('[data-testid="compare-tray-empty-slot"]')).toHaveLength(1);
    const links = tray()!.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toBe('대안에서 고르기');
    expect(links[0].getAttribute('href')).toBe('/ko/products/paper/alternatives');
  });

  it('asks for one more service on the alternatives page, where each card already compares', () => {
    mockPathname.current = '/ko/products/paper/alternatives';
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(['paper']));
      render(<CompareTray />);
      expect(tray()!.querySelector('a')).toBeNull();
      expect(tray()!.querySelector('[data-testid="compare-tray-empty-slot"]')?.textContent).toBe('하나 더 담을 자리');
    } finally {
      mockPathname.current = '/ko';
    }
  });

  it('removes one service from its chip and keeps the other', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(['paper', 'removed-b']));
    render(<CompareTray />);

    // A service that can no longer be read still shows a chip that removes it.
    click(tray()!.querySelector<HTMLButtonElement>('button[aria-label="removed-b 비교에서 빼기"]'));

    expect(stored()).toEqual(['paper']);
    expect(container.querySelectorAll('[data-testid="compare-tray-empty-slot"]')).toHaveLength(1);
  });

  it('opens the comparison from the tray and keeps the selection until the comparison is on screen', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(['paper', 'notes']));
    render(<CompareTray />);
    const compare = tray()!.querySelector('a')!;
    compare.addEventListener('click', event => event.preventDefault());

    click(compare);

    expect(stored()).toEqual(['paper', 'notes']);
    expect(tray()).not.toBeNull();
    expect(mockTrack).toHaveBeenCalledWith('compare_cta_clicked', {
      productSlug: 'paper',
      action: 'navigate',
      source: 'direct',
      compareCount: 2,
      targetSlug: 'notes',
    });
  });

  it('lifts the toasts and the scroll-to-top button above itself while it is open', () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 64 } as DOMRect);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(['paper']));
      render(<CompareTray />);
      expect(document.documentElement.style.getPropertyValue('--bottom-dock-tray')).toBe('76px');

      click(tray()!.querySelector<HTMLButtonElement>('button[aria-label="Name of paper 비교에서 빼기"]'));

      expect(tray()).toBeNull();
      expect(document.documentElement.style.getPropertyValue('--bottom-dock-tray')).toBe('');
    } finally {
      rect.mockRestore();
    }
  });
});
