// @vitest-environment jsdom

import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { CompareTray } from './CompareTray';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const state = vi.hoisted(() => ({ list: ['figma'] }));
vi.mock('@darun/analytics-client', () => ({ track: vi.fn(), AnalyticsEvents: {} }));
vi.mock('@darun/utils-router', () => ({
  Link: (props: React.ComponentProps<'a'>) => <a {...props} />,
  usePathname: () => '/ko',
}));
vi.mock('next-intl', () => ({ useLocale: () => 'ko', useTranslations: () => (key: string) => key }));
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
