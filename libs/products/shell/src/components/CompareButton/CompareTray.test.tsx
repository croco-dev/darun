// @vitest-environment jsdom

import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { CompareTray } from './CompareTray';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const state = vi.hoisted(() => ({ list: ['figma'] }));
const translate = vi.hoisted(() => vi.fn((key: string, _values?: Record<string, string>) => key));
vi.mock('@darun/analytics-client', () => ({ track: vi.fn(), AnalyticsEvents: {} }));
vi.mock('@darun/utils-router', () => ({
  Link: (props: React.ComponentProps<'a'>) => <a {...props} />,
  usePathname: () => '/ko',
}));
vi.mock('next-intl', () => ({ useLocale: () => 'ko', useTranslations: () => translate }));
vi.mock('./compareList', () => ({
  MAX_COMPARE_ITEMS: 2,
  useCompareList: () => state.list,
  writeCompareList: (list: string[]) => void (state.list = list),
}));

it('keeps the service name while the next pages read it again', async () => {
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
  state.list = ['figma'];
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
  state.list = ['figma', 'notion'];
  const client = new ApolloClient({ cache: new InMemoryCache(), link: new ApolloLink(() => new Observable(() => {})) });
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const show = () =>
    act(async () =>
      root.render(
        <ApolloProvider client={client}>
          <CompareTray compareHash={`#${state.list.length}`} />
        </ApolloProvider>
      )
    );
  try {
    await show();
    const [first, second] = container.querySelectorAll('button');
    first.focus();
    await act(async () => first.click());
    await show();

    expect(container.querySelectorAll('button')).toHaveLength(1);
    expect(document.activeElement).toBe(second);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    client.stop();
  }
});
