// @vitest-environment jsdom
import { gql, type ApolloClient } from '@apollo/client';
import { useApolloClient, useQuery } from '@apollo/client/react';
import { act, cleanup, render, screen } from '@testing-library/react';
import React, { useEffect } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ClientRootProvider } from '../app/client';

const state = vi.hoisted(() => ({ locale: 'ko', pathname: '/ko' }));
vi.mock('next-intl', () => ({ useLocale: () => state.locale, useTranslations: () => (key: string) => key }));
vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => state.pathname,
}));
vi.mock('next-client-cookies', () => ({
  useCookies: () => ({ get: () => undefined, set: () => {}, remove: () => {} }),
}));
vi.mock('@darun/analytics-client', () => ({ initPostHog: () => {} }));
vi.mock('@darun/provider-auth/client', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@darun/ui', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/ui')>()),
  ToastProvider: ({ children }: { children: React.ReactNode }) => children,
}));

const query = gql`
  query ProviderLocaleRegression($locale: String!) {
    productBySlug(slug: "provider-locale", locale: $locale) {
      id
      name
      voteCount
      features {
        id
        name
      }
    }
  }
`;

function Product() {
  const { data } = useQuery<{ productBySlug: { name: string; voteCount: number; features: { name: string }[] } }>(
    query,
    {
      variables: { locale: state.locale },
      fetchPolicy: 'cache-only',
    }
  );
  return <output>{JSON.stringify(data?.productBySlug)}</output>;
}

function write(client: ApolloClient, locale: string, voteCount: number) {
  client.writeQuery({
    query,
    variables: { locale },
    data: {
      productBySlug: {
        __typename: 'Product',
        id: 'provider-locale',
        name: locale === 'ko' ? '한글 상품' : 'English product',
        voteCount,
        features: [
          { __typename: 'Feature', id: 'provider-feature', name: locale === 'ko' ? '한글 기능' : 'English feature' },
        ],
      },
    },
  });
}

afterEach(() => {
  cleanup();
  state.locale = 'ko';
  state.pathname = '/ko';
});

describe('ClientRootProvider Apollo cache', () => {
  it('isolates separate server renders and the browser', () => {
    const renderedClients: ReturnType<typeof useApolloClient>[] = [];
    function RecordClient() {
      renderedClients.push(useApolloClient());
      return null;
    }
    const page = (
      <ClientRootProvider>
        <RecordClient />
      </ClientRootProvider>
    );

    vi.stubGlobal('window', undefined);
    try {
      renderToString(page);
      renderToString(page);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(renderedClients).toHaveLength(2);
    expect(renderedClients[0]).not.toBe(renderedClients[1]);

    render(page);
    expect(renderedClients).toHaveLength(3);
    expect(new Set(renderedClients).size).toBe(3);
  });

  it('keeps same-page updates and isolates a returned path from earlier results', async () => {
    let currentClient!: ApolloClient;
    let mountCount = 0;
    function Products() {
      const client = useApolloClient();
      useEffect(() => {
        currentClient = client;
      }, [client]);
      useEffect(() => {
        mountCount += 1;
      }, []);
      return <Product />;
    }
    const page = () => (
      <ClientRootProvider>
        <Products />
      </ClientRootProvider>
    );
    const view = render(page());
    const original = currentClient;
    await act(async () => write(original, 'ko', 2));
    expect(screen.getByRole('status').textContent).toContain('한글 상품');

    view.rerender(page());
    expect(currentClient).toBe(original);
    await act(async () => write(original, 'ko', 4));
    expect(screen.getByRole('status').textContent).toContain('"voteCount":4');

    state.pathname = '/ko/ranking';
    view.rerender(page());
    expect(currentClient).not.toBe(original);
    expect(screen.getByRole('status').textContent).toBe('');

    state.locale = 'en';
    state.pathname = '/en';
    view.rerender(page());
    await act(async () => write(currentClient, 'en', 7));
    expect(screen.getByRole('status').textContent).toContain('English feature');

    state.locale = 'ko';
    state.pathname = '/ko';
    view.rerender(page());
    expect(currentClient).not.toBe(original);
    await act(async () => write(original, 'ko', 8));
    expect(screen.getByRole('status').textContent).toBe('');
    await act(async () => write(currentClient, 'ko', 9));
    expect(screen.getByRole('status').textContent).toContain('한글 기능');
    expect(screen.getByRole('status').textContent).toContain('"voteCount":9');
    expect(mountCount).toBe(1);
  });
});

describe('ClientRootProvider bundle', () => {
  it('ships no animation runtime, since no page animates with it', () => {
    const manifest = JSON.parse(readFileSync(resolve(__dirname, '../package.json'), 'utf8'));
    expect({ ...manifest.dependencies, ...manifest.devDependencies }).not.toHaveProperty('framer-motion');
    expect(readFileSync(resolve(__dirname, '../app/client.tsx'), 'utf8')).not.toMatch(/MotionProvider|framer-motion/);
  });
});
