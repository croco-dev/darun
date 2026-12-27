// @vitest-environment jsdom

import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { ToastProvider } from '@darun/ui';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { ProductRow } from '../components/ProductRowList';
import { RecentlyVotedProductList } from '../components/RecentlyVotedProductList';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// Every page of the site renders inside the toast provider, which the short compare button reports to.
const createPageRoot = (element: HTMLElement): Root => {
  const pageRoot = createRoot(element);
  return {
    render: node => pageRoot.render(<ToastProvider closeAriaLabel="알림 닫기">{node}</ToastProvider>),
    unmount: () => pageRoot.unmount(),
  };
};

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'ko',
  useFormatter: () => ({ dateTimeRange: () => '12월 6일 – 12월 13일' }),
}));
vi.mock('@darun/analytics-client', () => ({ track: vi.fn(), AnalyticsEvents: {} }));
vi.mock('@darun/utils-router', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

afterEach(() => document.body.replaceChildren());

it('sends readers to the overall ranking when no service was recommended this week', async () => {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      () =>
        new Observable(observer => {
          observer.next({
            data: {
              recentlyVotedProducts: {
                __typename: 'RecentlyVotedProducts',
                startsAt: '2026-12-06T00:00:00Z',
                endsAt: '2026-12-13T00:00:00Z',
                entries: [],
              },
            },
          });
          observer.complete();
        })
    ),
  });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createPageRoot(container);

  await act(async () => {
    root.render(
      <ApolloProvider client={client}>
        <RecentlyVotedProductList />
      </ApolloProvider>
    );
  });

  expect(container.textContent).toContain('empty');
  const action = container.querySelector('a[href="/ko/ranking"]');
  expect(action?.textContent).toBe('back');

  act(() => root.unmount());
  client.stop();
});

it('draws the last-7-days ranking with the same ranked row as the overall ranking', async () => {
  const product = {
    __typename: 'Product',
    id: 'p1',
    name: 'Notion',
    slug: 'notion',
    logoUrl: null,
    summary: 'Docs',
    tags: [{ __typename: 'Tag', id: 't1', name: '생산성' }],
  };
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      () =>
        new Observable(observer => {
          observer.next({
            data: {
              recentlyVotedProducts: {
                __typename: 'RecentlyVotedProducts',
                startsAt: '2026-12-06T00:00:00Z',
                endsAt: '2026-12-13T00:00:00Z',
                entries: [{ __typename: 'RecentlyVotedProduct', voteCount: 4, product }],
              },
            },
          });
          observer.complete();
        })
    ),
  });
  const container = document.body.appendChild(document.createElement('div'));
  const root = createPageRoot(container);

  await act(async () => {
    root.render(
      <ApolloProvider client={client}>
        <RecentlyVotedProductList />
      </ApolloProvider>
    );
  });

  const recentCard = container.querySelector('ol > li')!;
  expect(recentCard.textContent).toContain('votes');
  act(() =>
    root.render(
      <ol>
        <ProductRow product={product} rank={1} href="/ko/products/notion?from=trending" />
      </ol>
    )
  );
  const overallCard = container.querySelector('li')!;
  expect(recentCard.className).toBe(overallCard.className);
  expect(recentCard.querySelector('a')?.getAttribute('href')).toBe('/ko/products/notion?from=trending');

  act(() => root.unmount());
  client.stop();
});
