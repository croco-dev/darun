// @vitest-environment jsdom

import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, expect, it, vi } from 'vitest';
import { getCompareListSnapshot, writeCompareList } from './compareList';
import { CompareTray } from './CompareTray';
import { ComparisonOpened } from './ComparisonOpened';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const state = vi.hoisted(() => ({ pathname: '/ko' }));
const translate = vi.hoisted(() => vi.fn((key: string, _values?: Record<string, string>) => key));
vi.mock('@darun/analytics-client', () => ({ track: vi.fn(), AnalyticsEvents: {} }));
vi.mock('@darun/utils-router', () => ({
  // Like the router's link, only a plain click navigates this tab.
  Link: ({
    onClick,
    onNavigate,
    prefetch: _prefetch,
    ...props
  }: React.ComponentProps<'a'> & { onNavigate?: () => void; prefetch?: boolean }) => (
    <a
      {...props}
      onClick={event => {
        onClick?.(event);
        if (!event.metaKey) onNavigate?.();
        event.preventDefault();
      }}
    />
  ),
  usePathname: () => state.pathname,
}));
vi.mock('next-intl', () => ({ useLocale: () => 'ko', useTranslations: () => translate }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  state.pathname = '/ko';
});

it('keeps the service name while the next pages read it again', async () => {
  writeCompareList(['figma']);
  const clientWith = (link: ApolloLink) => new ApolloClient({ cache: new InMemoryCache(), link });
  const answered = clientWith(
    new ApolloLink(
      () =>
        new Observable(observer => {
          observer.next({ data: { productBySlug: { __typename: 'Product', id: 'a', name: 'Figma', logoUrl: null } } });
          observer.complete();
        })
    )
  );
  const waiting = [0, 1].map(() => clientWith(new ApolloLink(() => new Observable(() => {}))));
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const renderWith = (client: ApolloClient) =>
    act(async () =>
      root.render(
        <ApolloProvider client={client}>
          <CompareTray />
        </ApolloProvider>
      )
    );
  try {
    await renderWith(answered);
    expect(container.textContent).toContain('Figma');
    for (const client of waiting) {
      await renderWith(client);
      expect(container.textContent).toContain('Figma');
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
    answered.stop();
    waiting.forEach(client => client.stop());
  }
});

it('drops the earlier name and logo once the service is no longer public', async () => {
  writeCompareList(['figma']);
  const clientWith = (product: object | null | undefined) =>
    new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        () =>
          new Observable(observer => {
            if (product === undefined) return;
            observer.next({ data: { productBySlug: product } });
            observer.complete();
          })
      ),
    });
  const figma = { __typename: 'Product', id: 'a', name: 'Figma', logoUrl: 'https://example.com/figma.png' };
  const pages = [figma, undefined, null, undefined].map(clientWith);
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const shown: { name: string | null | undefined; logo: string | null | undefined }[] = [];
  try {
    for (const client of pages) {
      await act(async () =>
        root.render(
          <ApolloProvider client={client}>
            <CompareTray />
          </ApolloProvider>
        )
      );
      shown.push({
        name: container.querySelector('li span')?.textContent,
        logo: container.querySelector('img')?.getAttribute('src'),
      });
    }
    expect(shown).toEqual([
      { name: 'Figma', logo: 'https://example.com/figma.png' },
      { name: 'Figma', logo: 'https://example.com/figma.png' },
      { name: 'figma', logo: '/images/default-product-icon.svg' },
      { name: 'figma', logo: '/images/default-product-icon.svg' },
    ]);
    expect(translate).toHaveBeenLastCalledWith('remove', { name: 'figma' });
  } finally {
    await act(async () => root.unmount());
    container.remove();
    pages.forEach(client => client.stop());
  }
});

it('moves focus to the other service after removing one', async () => {
  writeCompareList(['figma', 'notion']);
  const client = new ApolloClient({ cache: new InMemoryCache(), link: new ApolloLink(() => new Observable(() => {})) });
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <ApolloProvider client={client}>
          <CompareTray />
        </ApolloProvider>
      )
    );
    const [first, second] = container.querySelectorAll('button');
    first.focus();
    await act(async () => first.click());

    expect(container.querySelectorAll('button')).toHaveLength(1);
    expect(document.activeElement).toBe(second);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    client.stop();
  }
});

async function pressCompare(click: MouseEventInit = {}) {
  const client = new ApolloClient({ cache: new InMemoryCache(), link: new ApolloLink(() => new Observable(() => {})) });
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <ApolloProvider client={client}>
        <CompareTray compareHash="#compare-field-feature-history" />
      </ApolloProvider>
    )
  );
  await act(async () => {
    container
      .querySelector('a[href="/ko/compare/figma/notion#compare-field-feature-history"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...click }));
  });
  await act(async () => root.unmount());
  container.remove();
  client.stop();
}

async function showComparison(pathname: string) {
  state.pathname = pathname;
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  await act(async () => root.render(<ComparisonOpened />));
  await act(async () => root.unmount());
  container.remove();
}

it('starts the next comparison from an empty tray once the comparison is on screen', async () => {
  writeCompareList(['figma', 'notion']);
  await pressCompare();
  expect(getCompareListSnapshot()).toEqual(['figma', 'notion']);

  await showComparison('/ko/compare/figma/notion');
  expect(getCompareListSnapshot()).toEqual([]);
});

it('keeps both services when the comparison opens in a new tab', async () => {
  writeCompareList(['figma', 'notion']);
  await pressCompare({ metaKey: true });
  await showComparison('/ko/compare/figma/notion');

  expect(getCompareListSnapshot()).toEqual(['figma', 'notion']);
});

it('keeps a selection the opened comparison did not use', async () => {
  writeCompareList(['figma', 'notion']);
  await pressCompare();
  await showComparison('/ko/compare/slack/trello');
  expect(getCompareListSnapshot()).toEqual(['figma', 'notion']);

  await pressCompare();
  writeCompareList(['figma', 'slack']);
  await showComparison('/ko/compare/figma/notion');
  expect(getCompareListSnapshot()).toEqual(['figma', 'slack']);
});

it('stores nothing when a comparison opens without a selection', async () => {
  await showComparison('/ko/compare/figma/notion');

  expect(localStorage.getItem('compare-products')).toBeNull();
});
