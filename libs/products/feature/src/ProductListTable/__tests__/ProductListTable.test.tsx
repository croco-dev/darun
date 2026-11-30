import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import type { PausedProductsOnProductListTableQuery } from '@darun/provider-graphql';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useProductListRefreshButton } from '../../ProductListRefreshButton/useProductListRefreshButton';
import { ProductListTable } from '../ProductListTable';

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

function PausedProductList() {
  const { refresh } = useProductListRefreshButton();
  return (
    <>
      <button type="button" onClick={() => void refresh()}>
        새로고침
      </button>
      <Suspense fallback={<p>불러오는 중</p>}>
        <ProductListTable pausedOnly />
      </Suspense>
    </>
  );
}

afterEach(cleanup);

describe('공개 중지 목록 페이지 이동', () => {
  it('다시 공개된 상품 때문에 마지막 페이지가 비면 첫 페이지로 돌아갈 수 있다', async () => {
    let totalCount = 51;
    const requests: (string | undefined)[] = [];
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            const after = operation.variables.after as string | undefined;
            requests.push(after);
            const edges = Array.from({ length: after ? totalCount - 50 : 50 }, (_, index) => {
              const number = index + (after ? 51 : 1);
              return {
                cursor: `cursor-${number}`,
                node: {
                  id: String(number),
                  slug: `service-${number}`,
                  name: `서비스 ${number}`,
                  summary: '',
                  logoUrl: '/images/default-product-icon.svg',
                },
              };
            });
            const data: PausedProductsOnProductListTableQuery = {
              allProducts: {
                totalCount,
                edges,
                pageInfo: {
                  startCursor: edges[0]?.cursor ?? null,
                  endCursor: edges[edges.length - 1]?.cursor ?? null,
                  hasNextPage: !after && totalCount > 50,
                  hasPreviousPage: !!after,
                },
              },
            };
            observer.next({ data });
            observer.complete();
          })
      ),
    });

    try {
      await act(async () =>
        render(
          <ApolloProvider client={client}>
            <PausedProductList />
          </ApolloProvider>
        )
      );
      await act(async () => fireEvent.click(screen.getByRole('button', { name: '다음' })));
      expect(await screen.findByRole('link', { name: '서비스 51' })).toBeTruthy();

      totalCount = 50;
      await act(async () => fireEvent.click(screen.getByRole('button', { name: '새로고침' })));
      expect(await screen.findByText('현재 페이지에 표시할 서비스가 없습니다.')).toBeTruthy();
      await act(async () => fireEvent.click(screen.getByRole('button', { name: '첫 페이지로' })));
      expect(await screen.findByRole('link', { name: '서비스 1' })).toBeTruthy();
      expect(screen.getByText(/총 50개의 서비스 중 1-50\s*번째 항목을 표시하고 있습니다\./)).toBeTruthy();
      expect(requests).toEqual([undefined, 'cursor-50', 'cursor-50', undefined]);
    } finally {
      cleanup();
      client.stop();
    }
  });
});
