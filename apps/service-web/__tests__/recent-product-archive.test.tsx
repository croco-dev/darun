import type { ReactNode } from 'react';
// @vitest-environment jsdom
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { RecentProductArchive } from '../app/[locale]/recent/RecentProductArchive';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@apollo/client/react', () => ({ useApolloClient: () => ({ query }) }));
vi.mock('@darun/products-shell', () => ({
  ProductRowList: ({ children }: { children: ReactNode }) => <ul>{children}</ul>,
  ProductRow: ({
    product,
    href,
    itemRef,
  }: {
    product: { name: string };
    href: string;
    itemRef?: (item: HTMLLIElement | null) => void;
  }) => (
    <li ref={itemRef}>
      <a href={href}>{product.name}</a>
    </li>
  ),
  ProductRowListSkeleton: () => null,
}));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('../i18n/navigation', () => ({ Link: 'a' }));

const product = (id: string) => ({
  id,
  slug: id,
  name: id,
  logoUrl: '',
  summary: '',
  publishedAt: '2026-12-06T15:00:00.000Z',
  tags: [],
});

afterEach(() => window.history.replaceState(null, ''));

it('preserves newer focus and rejects another activation of the finished cursor', async () => {
  const response = Promise.withResolvers<{
    data: { recentProductsPage: { products: ReturnType<typeof product>[]; nextCursor: null } };
  }>();
  query.mockReturnValue(response.promise);
  const container = document.createElement('main');
  const otherAction = document.createElement('button');
  document.body.append(container, otherAction);
  const root = createRoot(container);

  try {
    flushSync(() =>
      root.render(
        <RecentProductArchive initialPage={{ products: [product('first')], nextCursor: 'page-two' }} locale="en" />
      )
    );
    const loadMore = container.querySelector('button')!;
    loadMore.focus();
    loadMore.click();
    await nextTurn();

    // Queue input before React's scheduled work, but after the promise microtask.
    const input = nextTurn().then(() => {
      otherAction.focus();
      loadMore.click();
    });
    response.resolve({ data: { recentProductsPage: { products: [product('second')], nextCursor: null } } });
    await input;
    await nextTurn();
    await nextTurn();

    expect([...container.querySelectorAll('a')].map(link => link.textContent)).toEqual(['first', 'second']);
    expect(query).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(otherAction);
    expect(container.querySelector('button')).toBeNull();
  } finally {
    root.unmount();
    container.remove();
    otherAction.remove();
  }
});

it('shows the services added before the visitor left when they come back, unless the first page has moved', async () => {
  query.mockResolvedValue({ data: { recentProductsPage: { products: [product('second')], nextCursor: null } } });
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const container = document.createElement('main');
  document.body.append(container);
  const visit = async (nextCursor: string) => {
    const root = createRoot(container);
    flushSync(() =>
      root.render(<RecentProductArchive initialPage={{ products: [product('first')], nextCursor }} locale="en" />)
    );
    await nextTurn();
    return root;
  };
  const names = () => [...container.querySelectorAll('a')].map(link => link.textContent);

  try {
    const first = await visit('page-two');
    container.querySelector('button')!.click();
    await nextTurn();
    await nextTurn();
    expect(names()).toEqual(['first', 'second']);
    first.unmount();

    const returned = await visit('page-two');
    expect(names()).toEqual(['first', 'second']);
    expect(scrollTo).toHaveBeenCalled();
    returned.unmount();

    const changed = await visit('moved-page-two');
    expect(names()).toEqual(['first']);
    changed.unmount();
  } finally {
    scrollTo.mockRestore();
    container.remove();
  }
});

it('offers the ranking when no service has been added yet', () => {
  const container = document.createElement('main');
  document.body.append(container);
  const root = createRoot(container);

  try {
    flushSync(() => root.render(<RecentProductArchive initialPage={{ products: [], nextCursor: null }} locale="en" />));
    expect(container.textContent).toContain('empty');
    expect(container.querySelector('a[href="/ranking"]')?.textContent).toBe('browseRanking');
  } finally {
    flushSync(() => root.unmount());
    container.remove();
  }
});
