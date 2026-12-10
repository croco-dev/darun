// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import type { AdminProductsOnProductListTableQuery } from '@darun/provider-graphql';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductListTable } from '../ProductListTable';

const url = vi.hoisted(() => ({ search: new URLSearchParams() }));

vi.mock('@darun/utils-router', () => ({
  Link: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  useSearchParams: () => url.search,
  useReplaceSearchParams: () => (update: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(url.search.toString());
    update(next);
    url.search = next;
  },
}));

afterEach(cleanup);

function product(number: number, publishedAt: string | null) {
  return {
    id: String(number),
    slug: `service-${number}`,
    name: `서비스 ${number}`,
    summary: `요약 ${number}`,
    logoUrl: '/images/default-product-icon.svg',
    publishedAt,
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

function renderList(search: string, page: AdminProductsOnProductListTableQuery['adminProducts']) {
  url.search = new URLSearchParams(search);
  const variables: Record<string, unknown>[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          variables.push(operation.variables);
          observer.next({ data: { adminProducts: page } });
          observer.complete();
        })
    ),
  });
  render(
    <ApolloProvider client={client}>
      <ProductListTable />
    </ApolloProvider>
  );
  return variables;
}

describe('ProductListTable', () => {
  it('asks for the search, status, sort and page kept in the URL', async () => {
    const variables = renderList('q=fig&status=PAUSED&sort=RECENTLY_UPDATED&after=c1', {
      totalCount: 51,
      edges: [{ node: product(51, '2026-11-01T00:00:00.000Z') }],
      pageInfo: { endCursor: 'c51', hasNextPage: false },
    });
    expect(await screen.findByText('서비스 51')).toBeTruthy();
    expect(variables).toEqual([{ first: 50, after: 'c1', query: 'fig', status: 'PAUSED', sort: 'RECENTLY_UPDATED' }]);
    expect(screen.getByText('51개 중 51–51번째')).toBeTruthy();
    expect(screen.getByRole('radio', { name: '공개 중지' })).toHaveProperty('checked', true);
  });

  it('marks only unpublished services as drafts', async () => {
    renderList('', {
      totalCount: 2,
      edges: [{ node: product(1, null) }, { node: product(2, '2026-11-01T00:00:00.000Z') }],
      pageInfo: { endCursor: 'c2', hasNextPage: false },
    });
    const rows = await screen.findAllByRole('row');
    expect(rows[1]?.textContent).toContain('초안');
    expect(rows[2]?.textContent).not.toContain('초안');
  });

  it('keeps the visited cursor in the URL when moving to the next page', async () => {
    renderList('status=DRAFT', {
      totalCount: 120,
      edges: [{ node: product(1, null) }],
      pageInfo: { endCursor: 'c50', hasNextPage: true },
    });
    fireEvent.click(await screen.findByRole('button', { name: '다음' }));
    expect(url.search.toString()).toBe('status=DRAFT&after=c50');
  });

  it('tells an empty search result apart from an empty list and clears the conditions', async () => {
    renderList('q=none&sort=RECENTLY_UPDATED', {
      totalCount: 0,
      edges: [],
      pageInfo: { endCursor: null, hasNextPage: false },
    });
    fireEvent.click(await screen.findByRole('button', { name: '조건 지우기' }));
    expect(screen.getByText('조건에 맞는 서비스가 없습니다.')).toBeTruthy();
    expect(url.search.toString()).toBe('sort=RECENTLY_UPDATED');
  });
});
