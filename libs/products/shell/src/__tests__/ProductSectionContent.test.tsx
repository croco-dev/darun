// @vitest-environment jsdom

import { ApolloClient, ApolloLink, InMemoryCache, Observable, gql } from '@apollo/client';
import { ApolloProvider, useSuspenseQuery } from '@apollo/client/react';
import { NextIntlClientProvider } from 'next-intl';
import React, { act, Suspense } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { ProductSectionContent } from '../components/ProductSectionContent';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const QUERY = gql`
  query SectionFixture {
    sectionValue
  }
`;

function Section() {
  const { data, error, refetch } = useSuspenseQuery<{ sectionValue: string }>(QUERY, {
    fetchPolicy: 'network-only',
    errorPolicy: 'all',
  });
  return (
    <ProductSectionContent error={error} refetch={refetch}>
      <p>{data?.sectionValue}</p>
    </ProductSectionContent>
  );
}

let root: Root | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it('keeps a network failure inside its section and recovers it with retry', async () => {
  let requests = 0;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      () =>
        new Observable(observer => {
          requests += 1;
          if (requests === 1) {
            observer.error(new Error('network down'));
            return;
          }
          observer.next({ data: { sectionValue: 'Recovered section' } });
          observer.complete();
        })
    ),
  });
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);

  await act(async () =>
    root!.render(
      <NextIntlClientProvider
        locale="ko"
        messages={{ ProductDetail: { sectionStatus: { error: '이 영역을 불러오지 못했습니다.', retry: '다시 시도' } } }}
      >
        <ApolloProvider client={client}>
          <div id="main-content" tabIndex={-1}>
            <p>Other section</p>
            <section aria-label="섹션">
              <Suspense fallback="loading">
                <Section />
              </Suspense>
            </section>
          </div>
        </ApolloProvider>
      </NextIntlClientProvider>
    )
  );

  expect(container.textContent).toContain('Other section');
  expect(container.querySelector('[role="alert"]')?.textContent).toBe('이 영역을 불러오지 못했습니다.');

  container.querySelector('button')!.focus();
  await act(async () => container.querySelector('button')!.click());
  await act(async () => new Promise(resolve => setTimeout(resolve, 50)));

  expect(requests).toBe(2);
  expect(container.textContent).toContain('Recovered section');
  expect(container.querySelector('[role="alert"]')).toBeNull();
  // A home section has no focusable wrapper of its own, so focus moves to the enclosing section instead of the page start.
  expect(document.activeElement).toBe(container.querySelector('section'));
});
