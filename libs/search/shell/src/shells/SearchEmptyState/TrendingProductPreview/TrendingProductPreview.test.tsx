// @vitest-environment jsdom

import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { TrendingProductPreview } from './TrendingProductPreview';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock('@darun/analytics-client', () => ({ AnalyticsEvents: {}, track: vi.fn() }));
vi.mock('next-intl', () => ({
  useLocale: () => 'ko',
  useTranslations: () => (key: string) => key,
}));
vi.mock('@darun/utils-router', () => ({
  Link: ({ href, children, ...props }: React.ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('@darun/products-shell', () => ({
  ProductCard: ({ product }: { product: { name: string } }) => <article>{product.name}</article>,
  ProductSectionContent: ({ children }: { children: React.ReactNode }) => children,
}));

afterEach(() => document.body.replaceChildren());

it('shows the top-ranked services as cards', async () => {
  const names = ['Linear', 'Figma', 'Notion', 'Slack'];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      () =>
        new Observable(observer => {
          observer.next({
            data: {
              rankedProducts: names.map((name, index) => ({
                __typename: 'Product',
                id: String(index),
                name,
                slug: name.toLowerCase(),
                logoUrl: null,
                summary: null,
                voteCount: 1,
                tags: [],
              })),
            },
          });
          observer.complete();
        })
    ),
  });
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <ApolloProvider client={client}>
        <TrendingProductPreview fallback="loading" />
      </ApolloProvider>
    );
  });

  expect([...container.querySelectorAll('article')].map(card => card.textContent)).toEqual(names);

  act(() => root.unmount());
  client.stop();
});
