// @vitest-environment jsdom

import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { AnalyticsEvents, track } from '@darun/analytics-client';
import { Component, StrictMode, act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchProductResult } from '../../shells/SearchProductResult';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock('@darun/analytics-client', () => ({
  AnalyticsEvents: { SEARCH_PERFORMED: 'search_performed' },
  track: vi.fn(),
}));

vi.mock('next-intl', () => ({
  useLocale: () => 'ko',
  useTranslations: () => (key: string) => key,
}));

vi.mock('@darun/utils-router', () => ({
  useNavigate: () => vi.fn(),
  Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
  useSearchParams: () => new URLSearchParams({ query: 'url-not-the-request' }),
}));

vi.mock('@darun/products-shell', () => ({
  ProductCard: ({ product }: { product: { name: string } }) => <article>{product.name}</article>,
  ProductCardSkeleton: () => <div aria-hidden="true" />,
}));

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <p>failed</p> : this.props.children;
  }
}

const product = (id: number) => ({
  __typename: 'Product',
  id: String(id),
  slug: `product-${id}`,
  name: `Product ${id}`,
  logoUrl: null,
  summary: `Summary ${id}`,
  tags: [],
});

describe('검색 완료 분석', () => {
  let root: Root;
  let container: HTMLDivElement;
  let client: ApolloClient;
  let rankedProducts: Array<ReturnType<typeof product> & { voteCount: number }>;
  let holdRanking: boolean;
  let releaseRanking: (() => void) | undefined;
  const requests: {
    query: string;
    resolve: (count: number) => void;
    reject: (graphql: boolean) => void;
  }[] = [];

  beforeEach(() => {
    vi.mocked(track).mockClear();
    requests.length = 0;
    rankedProducts = [];
    holdRanking = false;
    releaseRanking = undefined;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            if (operation.operationName === 'CompactTrendingPreviewForSearchProductList') {
              const result = rankedProducts;
              const reply = () => {
                observer.next({ data: { rankedProducts: result } });
                observer.complete();
              };
              if (holdRanking) releaseRanking = reply;
              else reply();
              return;
            }
            if (operation.operationName === 'SearchDiscontinuationNotices') {
              observer.next({ data: { searchProductDiscontinuationNotices: [] } });
              observer.complete();
              return;
            }
            if (operation.operationName !== 'SearchProductsOnSearchProductList') {
              observer.next({ data: { publicProductCategories: [] } });
              observer.complete();
              return;
            }
            requests.push({
              query: operation.variables.query,
              resolve: count => {
                observer.next({
                  data: {
                    productSearchResults: Array.from({ length: count }, (_, i) => ({
                      product: product(i + 1),
                      coverScreenshot: null,
                      match: null,
                    })),
                  },
                });
                observer.complete();
              },
              reject: graphql => {
                if (graphql) {
                  observer.next({
                    data: { productSearchResults: [] },
                    errors: [{ message: 'search unavailable' }],
                  });
                  observer.complete();
                } else observer.error(new Error('network unavailable'));
              },
            });
          })
      ),
    });
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    client.stop();
    container.remove();
  });

  async function render(query: string) {
    await act(async () => {
      root.render(
        <StrictMode>
          <ApolloProvider client={client}>
            <ErrorBoundary>
              <SearchProductResult query={query} />
            </ErrorBoundary>
          </ApolloProvider>
        </StrictMode>
      );
    });
  }

  it.each([0, 1, 3])('%i건 정상 완료를 한 번 기록하고 재렌더에서는 중복하지 않는다', async count => {
    await render('  missing  ');
    expect(track).not.toHaveBeenCalled();
    await act(async () => requests[0].resolve(count));
    expect(container.textContent).toContain(count === 0 ? 'list.empty.noResults' : 'list.resultCount');
    expect(track).toHaveBeenCalledExactlyOnceWith(AnalyticsEvents.SEARCH_PERFORMED, {
      query: 'missing',
      resultCount: count,
    });
    await render('  missing  ');
    expect(track).toHaveBeenCalledTimes(1);
  });

  it('빈 검색어가 정상 완료되어도 기록하지 않는다', async () => {
    await render('   ');
    await act(async () => requests[0].resolve(0));
    expect(track).not.toHaveBeenCalled();
  });

  it('캐시의 카드 정보 갱신은 새로운 검색 완료로 기록하지 않는다', async () => {
    await render('first');
    await act(async () => requests[0].resolve(1));
    vi.useFakeTimers();
    try {
      await act(async () => {
        client.cache.modify({
          id: client.cache.identify(product(1)),
          fields: { name: () => 'Renamed product' },
        });
        await vi.runOnlyPendingTimersAsync();
      });
    } finally {
      vi.useRealTimers();
    }
    expect(container.textContent).toContain('Renamed product');
    expect(track).toHaveBeenCalledTimes(1);
  });

  it('검색어를 다시 열면 이전 카드 대신 현재 공개 상품을 요청한다', async () => {
    await render('repeat');
    await act(async () => requests[0].resolve(1));
    expect(container.textContent).toContain('Product 1');
    await render('other');
    await act(async () => requests[1].resolve(0));

    await render('repeat');
    expect(requests.map(request => request.query)).toEqual(['repeat', 'other', 'repeat']);
    await act(async () => requests[2].resolve(0));
    expect(container.textContent).not.toContain('Product 1');
  });

  it.each([true, false])('이전 응답이 보류된 검색어로 돌아오면 새로운 공개 상태를 요청한다 (%s)', async settleOther => {
    await render('repeat');
    await render('other');
    if (settleOther) await act(async () => requests[1].resolve(0));

    await render('repeat');
    expect(requests.map(request => request.query)).toEqual(['repeat', 'other', 'repeat']);
    await act(async () => requests[2].resolve(0));
    expect(container.textContent).toContain('list.empty.noResults');

    await act(async () => requests[0].resolve(1));
    if (!settleOther) await act(async () => requests[1].resolve(2));
    expect(container.textContent).toContain('list.empty.noResults');
    expect(container.textContent).not.toContain('Product 1');
    expect(track).toHaveBeenLastCalledWith('search_performed', { query: 'repeat', resultCount: 0 });
  });

  it('결과가 없는 다른 검색으로 이동하면 인기 상품을 다시 읽는다', async () => {
    rankedProducts = [{ ...product(42), voteCount: 10 }];
    await render('first empty');
    await act(async () => requests[0].resolve(0));
    expect(container.textContent).toContain('Product 42');

    rankedProducts = [{ ...product(43), voteCount: 5 }];
    await render('second empty');
    await act(async () => requests[1].resolve(0));
    expect(container.textContent).toContain('Product 43');
    expect(container.textContent).not.toContain('Product 42');
  });

  it('이전 인기 상품 조회가 끝나기 전에도 새 빈 검색은 최신 결과를 받는다', async () => {
    rankedProducts = [{ ...product(42), voteCount: 10 }];
    holdRanking = true;
    await render('first empty');
    await act(async () => requests[0].resolve(0));
    expect(releaseRanking).toBeDefined();

    rankedProducts = [{ ...product(43), voteCount: 5 }];
    holdRanking = false;
    await render('second empty');
    await act(async () => requests[1].resolve(0));
    expect(container.textContent).toContain('Product 43');

    await act(async () => releaseRanking?.());
    expect(container.textContent).toContain('Product 43');
    expect(container.textContent).not.toContain('Product 42');
  });

  it.each([false, true])('조회 실패를 정상 0건으로 기록하지 않는다 (GraphQL: %s)', async graphql => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await render('failure');
      await act(async () => requests[0].reject(graphql));
      expect(container.querySelector('[role="alert"]')?.textContent).toContain('검색 결과를 불러오지 못했습니다.');
      expect(track).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it('입력만 바뀐 조회와 늦은 이전 응답을 제외하고 현재 검색의 완료를 기록한다', async () => {
    await render('first');
    await render('second');
    expect(requests.map(request => request.query)).toEqual(['first', 'second']);
    expect(track).not.toHaveBeenCalled();
    await act(async () => requests[0].resolve(3));
    expect(track).not.toHaveBeenCalled();
    await act(async () => requests[1].resolve(0));
    expect(track).toHaveBeenCalledExactlyOnceWith('search_performed', {
      query: 'second',
      resultCount: 0,
    });
    await render('third');
    expect(track).toHaveBeenCalledTimes(1);
    await act(async () => requests[2].resolve(1));
    expect(track).toHaveBeenLastCalledWith('search_performed', {
      query: 'third',
      resultCount: 1,
    });
    expect(track).toHaveBeenCalledTimes(2);
    await vi.waitFor(() =>
      expect([...client.getObservableQueries('all')].some(observer => observer.variables.query === 'second')).toBe(
        false
      )
    );
    await render('second');
    expect(track).toHaveBeenCalledTimes(2);
    await act(async () => requests[3].resolve(0));
    expect(track).toHaveBeenLastCalledWith('search_performed', {
      query: 'second',
      resultCount: 0,
    });
    expect(track).toHaveBeenCalledTimes(3);
  });
});
