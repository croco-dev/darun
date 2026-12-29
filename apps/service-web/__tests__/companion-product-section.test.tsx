// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, it } from 'vitest';
import { CompanionProductSection } from '../app/[locale]/products/[slug]/CompanionProductSection';
import en from '../messages/en.json';

const product = {
  productId: '2',
  name: 'Figma',
  slug: 'figma',
  context: '화면을 함께 설계합니다',
  integrationDetails: 'Slack 알림을 연결합니다',
};

afterEach(cleanup);

function setup(
  responses: Array<
    | { companionProducts: Array<Omit<typeof product, 'integrationDetails'> & { integrationDetails: string | null }> }
    | Error
  >
) {
  let calls = 0;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      () =>
        new Observable(observer => {
          const result = responses[calls++];
          if (result instanceof Error) observer.error(result);
          else observer.next({ data: result });
          observer.complete();
        })
    ),
  });
  const view = render(
    <ApolloProvider client={client}>
      <NextIntlClientProvider locale="en" messages={en}>
        <p>Product details</p>
        <CompanionProductSection slug="slack" locale="en" />
      </NextIntlClientProvider>
    </ApolloProvider>
  );
  return { ...view, calls: () => calls };
}

it('links to the companion and shows context and confirmed integration only when provided', async () => {
  setup([
    {
      companionProducts: [
        product,
        { ...product, productId: '3', name: 'Notion', slug: 'notion', integrationDetails: null },
      ],
    },
  ]);
  expect((await screen.findByRole('link', { name: 'Figma' })).getAttribute('href')).toBe(
    '/en/products/figma?from=companion'
  );
  expect(screen.getByRole('link', { name: 'Notion' }).getAttribute('href')).toBe('/en/products/notion?from=companion');
  expect(screen.getAllByText('화면을 함께 설계합니다')).toHaveLength(2);
  expect(screen.getAllByText('Verified integration')).toHaveLength(1);
  expect(screen.getByText(/Slack 알림을 연결합니다/)).toBeTruthy();
});

it('hides the section for an empty list', async () => {
  const view = setup([{ companionProducts: [] }]);
  await waitFor(() => expect(view.calls()).toBe(1));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Tools used together' })).toBeNull());
});

it('shows an error and retries without affecting surrounding content', async () => {
  setup([new Error('network failure'), { companionProducts: [product] }]);
  expect((await screen.findByRole('alert')).textContent).toBe('Could not load tools used together.');
  expect(screen.getByText('Product details')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect((await screen.findByRole('link', { name: 'Figma' })).getAttribute('href')).toBe(
    '/en/products/figma?from=companion'
  );
  expect(screen.queryByRole('alert')).toBeNull();
});
