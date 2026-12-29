// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { SearchProductPage } from '@darun/pages-shell';
import { SearchProductsOnSearchProductListDocument } from '@darun/provider-graphql';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { Component, Suspense, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SearchProductList } from '../../../libs/search/shell/src/components/SearchProductList/SearchProductList';
import LocaleError from '../app/[locale]/error';
import SearchError from '../app/[locale]/search/error';
import GlobalError from '../app/global-error';
import en from '../messages/en.json';
import ko from '../messages/ko.json';

const route = vi.hoisted(() => ({ locale: 'ko', query: 'notion' }));
vi.mock('next/navigation', () => ({
  useParams: () => ({ locale: route.locale }),
  useSearchParams: () => new URLSearchParams({ query: route.query }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));
vi.mock('@darun/analytics-client', () => ({
  AnalyticsEvents: {},
  track: vi.fn(),
}));
vi.mock('../i18n/navigation', () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('@darun/ui-layout', async () => ({
  ...(await import('../../../libs/shared/ui-layout/src/normalizeSearchQuery')),
  Layout: ({ children }: { children: ReactNode }) => children,
  SearchForm: () => null,
}));
vi.mock('@darun/products-shell', async () => ({
  ...(await vi.importActual<typeof import('@darun/products-shell')>('@darun/products-shell')),
  ProductCard: ({ product }: { product: { name: string } }) => <article>{product.name}</article>,
}));

class SearchBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  reset = () => this.setState({ error: null });
  render() {
    return this.state.error ? <SearchError error={this.state.error} retry={this.reset} /> : this.props.children;
  }
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  route.locale = 'ko';
});

describe('route error recovery', () => {
  it('앱 전체 오류 화면도 Next의 재조회 retry를 실행한다', () => {
    const retry = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<GlobalError error={new Error('layout unavailable')} retry={retry} />);

    fireEvent.click(screen.getByRole('button', { name: /다시 시도/ }));

    expect(retry).toHaveBeenCalledOnce();
  });

  it.each(['ko', 'en'])('%s 서버 오류는 Next의 재조회 retry를 실행한다', locale => {
    route.locale = locale;
    const retry = vi.fn();
    render(
      <NextIntlClientProvider locale={locale} messages={locale === 'ko' ? ko : en}>
        <LocaleError error={new Error('server unavailable')} retry={retry} />
      </NextIntlClientProvider>
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: locale === 'ko' ? '다시 시도' : 'Try again',
      })
    );
    expect(retry).toHaveBeenCalledOnce();
  });

  it.each(['CompactCategoriesForSearchProductList', 'CompactTrendingPreviewForSearchProductList'])(
    '검색어가 없는 화면에서 %s 실패는 그 영역에서만 다시 시도해 복구한다',
    async operationName => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const requests: Array<() => void> = [];
      const client = new ApolloClient({
        cache: new InMemoryCache(),
        link: new ApolloLink(
          operation =>
            new Observable(observer => {
              const succeed = () => {
                observer.next({ data: { publicProductCategories: [], rankedProducts: [] } });
                observer.complete();
              };
              if (operation.operationName === operationName && [undefined, 8].includes(operation.variables.first)) {
                requests.push(succeed);
                if (requests.length === 1) {
                  observer.next({ errors: [{ message: 'initial discovery failed' }] });
                  observer.complete();
                }
              } else succeed();
            })
        ),
      });

      try {
        await act(async () =>
          render(
            <NextIntlClientProvider locale="ko" messages={ko}>
              <ApolloProvider client={client}>
                <SearchBoundary>
                  <SearchProductPage searchParams={{}} />
                </SearchBoundary>
              </ApolloProvider>
            </NextIntlClientProvider>
          )
        );
        expect(screen.queryByTestId('error-search')).toBeNull();
        expect(screen.getByRole('alert').textContent).toBe('이 영역을 불러오지 못했습니다.');
        const regionTitle =
          operationName === 'CompactCategoriesForSearchProductList'
            ? ko.Search.page.categoriesTitle
            : ko.Search.page.trendingTitle;
        const focusedRegionTitle = () => document.activeElement?.querySelector('h2')?.textContent;
        await act(async () => fireEvent.click(screen.getByRole('button', { name: '다시 시도' })));
        expect(requests).toHaveLength(2);
        expect(focusedRegionTitle()).toBe(regionTitle);
        await act(async () => requests[1]());
        expect(screen.queryByRole('alert')).toBeNull();
        expect(focusedRegionTitle()).toBe(regionTitle);
        expect(screen.getByTestId('category-shortcut-grid')).toBeTruthy();
        expect(screen.getByTestId('trending-preview')).toBeTruthy();
      } finally {
        cleanup();
        client.stop();
      }
    }
  );

  it('검색어가 없는 화면을 다시 열면 보류된 인기 상품 응답과 별도로 조회한다', async () => {
    const requests: Array<(includeOldProduct: boolean) => void> = [];
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            if (
              operation.operationName === 'CompactTrendingPreviewForSearchProductList' &&
              operation.variables.first === 8
            ) {
              requests.push(includeOldProduct => {
                observer.next({
                  data: {
                    rankedProducts: includeOldProduct
                      ? [
                          {
                            __typename: 'Product',
                            id: 'paused',
                            name: '이전 인기 상품',
                            slug: 'paused',
                            logoUrl: null,
                            summary: '',
                            voteCount: 1,
                            tags: [],
                          },
                        ]
                      : [],
                  },
                });
                observer.complete();
              });
              return;
            }
            observer.next({
              data: {
                publicProductCategories: [],
                rankedProducts: [],
                productSearchResults: [],
                searchMagazineTitles: [],
                visualFlows: { edges: [] },
                searchProductDiscontinuationNotices: [],
              },
            });
            observer.complete();
          })
      ),
    });
    const page = (query?: string) => (
      <NextIntlClientProvider locale="ko" messages={ko}>
        <ApolloProvider client={client}>
          <SearchProductPage searchParams={{ query }} />
        </ApolloProvider>
      </NextIntlClientProvider>
    );
    try {
      const view = render(page());
      expect(requests).toHaveLength(1);
      await act(async () => view.rerender(page('other')));
      await act(async () => view.rerender(page()));
      expect(requests).toHaveLength(2);
      await act(async () => requests[1](false));
      expect(screen.getByTestId('trending-preview')).toBeTruthy();
      await act(async () => requests[0](true));
      expect(screen.queryByText('이전 인기 상품')).toBeNull();
    } finally {
      cleanup();
      client.stop();
    }
  });

  it.each([
    ['ko', 'SearchProductsOnSearchProductList'],
    ['en', 'SearchProductsOnSearchProductList'],
    ['ko', 'CompactTrendingPreviewForSearchProductList'],
    ['en', 'CompactTrendingPreviewForSearchProductList'],
  ])('%s %s: 즉시 재시도와 반복 실패 뒤에도 같은 조회를 새로 요청한다', async (locale, target) => {
    route.locale = locale;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let unrelatedRequests = 0;
    const successfulReads: (string | undefined)[] = [];
    const requests: {
      variables: Record<string, unknown>;
      fail: () => void;
      succeed: () => void;
    }[] = [];
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            if (
              operation.operationName === 'SearchProductsOnSearchProductList' &&
              (operation.variables.query !== 'notion' || operation.variables.locale !== locale)
            ) {
              unrelatedRequests++;
              observer.error(new Error('unrelated failure'));
              return;
            }
            if (operation.operationName !== target) {
              successfulReads.push(operation.operationName);
              observer.next({
                data: {
                  productSearchResults: [],
                  searchProductDiscontinuationNotices: [],
                  searchProducts: [],
                  publicProductCategories: [],
                  rankedProducts: [],
                },
              });
              observer.complete();
              return;
            }
            requests.push({
              variables: operation.variables,
              fail: () => observer.error(new Error('temporary search failure')),
              succeed: () => {
                observer.next({
                  data: {
                    publicProductCategories: [],
                    rankedProducts: [],
                    productSearchResults: [
                      {
                        match: null,
                        coverScreenshot: null,
                        product: {
                          __typename: 'Product',
                          id: 'notion',
                          slug: 'notion',
                          name: 'Recovered Notion',
                          summary: 'Recovered',
                          logoUrl: null,
                          tags: [],
                        },
                      },
                    ],
                  },
                });
                observer.complete();
              },
            });
          })
      ),
    });
    const unrelated = [
      { query: 'other', locale },
      { query: 'notion', locale: locale === 'ko' ? 'en' : 'ko' },
    ].map(variables =>
      client
        .watchQuery({
          query: SearchProductsOnSearchProductListDocument,
          variables,
        })
        .subscribe({ next: () => {}, error: () => {} })
    );
    try {
      await act(async () =>
        render(
          <NextIntlClientProvider locale={locale} messages={locale === 'ko' ? ko : en}>
            <ApolloProvider client={client}>
              <SearchBoundary>
                <Suspense fallback={<p>loading</p>}>
                  <SearchProductList query={route.query} />
                </Suspense>
              </SearchBoundary>
            </ApolloProvider>
          </NextIntlClientProvider>
        )
      );
      expect(requests).toHaveLength(1);
      await act(async () => requests[0].fail());
      const initialSuccessfulReads = [...successfulReads];
      const retryName = locale === 'ko' ? '다시 시도' : 'Try again';
      const isMainSearch = target === 'SearchProductsOnSearchProductList';
      const expectZeroResults = () => {
        expect(screen.queryByTestId('error-search')).toBeNull();
        expect(
          screen.getByText(locale === 'ko' ? '‘notion’에 맞는 서비스가 없습니다.' : 'No services found for ‘notion’.')
        ).toBeTruthy();
        // Popular services are the only suggestion beside the no-results heading.
        expect(screen.getByTestId('search-empty-trending')).toBeTruthy();
      };
      if (!isMainSearch) expectZeroResults();
      await act(async () => {
        const button = screen.getByRole('button', { name: retryName });
        fireEvent.click(button);
        fireEvent.click(button);
      });
      expect(requests).toHaveLength(2);
      if (isMainSearch) {
        expect(document.querySelector('[aria-busy="true"][aria-live="polite"]')).toBeTruthy();
      } else {
        expectZeroResults();
        expect(screen.queryByRole('button', { name: retryName })).toBeNull();
        expect(screen.getByRole('status').textContent).toBe(locale === 'ko' ? '불러오는 중입니다.' : 'Loading…');
      }
      await act(async () => requests[1].fail());
      expect(screen.getByRole('button', { name: retryName })).toBeTruthy();
      await act(async () => fireEvent.click(screen.getByRole('button', { name: retryName })));
      expect(requests).toHaveLength(3);
      expect(requests.map(request => request.variables)).toEqual(
        Array.from({ length: 3 }, () =>
          target === 'SearchProductsOnSearchProductList' ? { query: 'notion', locale } : { first: 3, locale }
        )
      );
      await act(async () => requests[2].succeed());
      if (target === 'SearchProductsOnSearchProductList') expect(screen.getByText('Recovered Notion')).toBeTruthy();
      else expectZeroResults();
      for (const name of initialSuccessfulReads) {
        expect(successfulReads.filter(operation => operation === name)).toHaveLength(1);
      }
      expect(unrelatedRequests).toBe(2);
    } finally {
      cleanup();
      unrelated.forEach(subscription => subscription.unsubscribe());
      client.stop();
    }
  });
});

it.each(['MagazineMatches', 'FlowMatches', 'SearchProductsOnSearchProductList', 'SearchDiscontinuationNotices'])(
  '%s 실패 중에도 나머지 검색 결과를 열고 실패한 유형만 재시도한다',
  async target => {
    let unavailable = true;
    let finishRetry: (() => void) | undefined;
    const calls: (string | undefined)[] = [];
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            const name = operation.operationName;
            calls.push(name);
            if (name === target && unavailable) {
              if (target === 'SearchDiscontinuationNotices') {
                observer.next({ errors: [{ message: 'temporary failure' }] });
                observer.complete();
              } else observer.error(new Error('temporary failure'));
              return;
            }
            const succeed = () => {
              observer.next({
                data: {
                  searchMagazineTitles: [{ slug: 'workflow.md', title: '결제 안내' }],
                  visualFlows: {
                    edges: [
                      { node: { id: 'a', product: { name: '노트' }, title: '구독 관리', matchedStep: 2 } },
                      { node: { id: 'b', product: { name: '기록' }, title: '결제 설정', matchedStep: null } },
                    ],
                  },
                  searchProductDiscontinuationNotices: [{ slug: 'old-pay', name: '이전 결제 서비스' }],
                  productSearchResults: [
                    {
                      match: null,
                      coverScreenshot: null,
                      product: { id: 'pay', slug: 'pay', name: '결제 서비스', summary: '', logoUrl: null, tags: [] },
                    },
                  ],
                },
              });
              observer.complete();
            };
            if (name === target) finishRetry = succeed;
            else succeed();
          })
      ),
    });
    try {
      await act(async () => {
        render(
          <NextIntlClientProvider locale="ko" messages={ko}>
            <ApolloProvider client={client}>
              <SearchProductPage searchParams={{ query: '결제' }} />
            </ApolloProvider>
          </NextIntlClientProvider>
        );
      });
      const retry = await screen.findByRole('button', { name: '다시 시도' });
      if (target !== 'MagazineMatches') expect(await screen.findByText('결제 안내')).toBeTruthy();
      if (target !== 'FlowMatches') expect(await screen.findByText('노트 · 구독 관리 · 2단계')).toBeTruthy();
      if (target !== 'SearchProductsOnSearchProductList') expect(await screen.findByText('결제 서비스')).toBeTruthy();
      if (target !== 'SearchDiscontinuationNotices')
        expect(await screen.findByRole('link', { name: '이전 결제 서비스' })).toBeTruthy();
      const previous = calls.length;
      unavailable = false;
      await act(async () => {
        fireEvent.click(retry);
      });
      if (target === 'SearchProductsOnSearchProductList')
        expect(screen.getByRole('link', { name: '이전 결제 서비스' })).toBeTruthy();
      if (target === 'SearchDiscontinuationNotices') expect(screen.getByText('결제 서비스')).toBeTruthy();
      expect(finishRetry).toBeDefined();
      await act(async () => finishRetry?.());
      expect((await screen.findByText('결제 안내')).getAttribute('href')).toBe('/ko/magazines/workflow%2Emd');
      expect((await screen.findByText('노트 · 구독 관리 · 2단계')).getAttribute('href')).toBe(
        'https://visual.darun.io/flows/a?step=2'
      );
      expect((await screen.findByText('기록 · 결제 설정')).getAttribute('href')).toBe(
        'https://visual.darun.io/flows/b'
      );
      expect(await screen.findByText('결제 서비스')).toBeTruthy();
      expect((await screen.findByRole('link', { name: '이전 결제 서비스' })).getAttribute('href')).toBe(
        '/ko/products/old-pay?from=search'
      );
      expect(screen.queryByRole('alert')).toBeNull();
      // Recovered product results also look up whether the query names a category.
      const categoryLookup =
        target === 'SearchProductsOnSearchProductList' ? ['CompactCategoriesForSearchProductList'] : [];
      expect(calls.slice(previous)).toEqual([target, ...categoryLookup]);
    } finally {
      cleanup();
      client.stop();
    }
  }
);

it.each(['방법', '구독', '가'.repeat(100), '가'.repeat(101)])(
  '서비스가 비어도 현재 검색어에 일치한 글이나 플로를 표시하고 제한을 안내한다 (%#)',
  async query => {
    const requested: (string | undefined)[] = [];
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            const term = operation.variables.query;
            if (term === query) requested.push(operation.operationName);
            observer.next({
              data: {
                searchMagazineTitles: term === '방법' ? [{ slug: 'guide', title: '결제 방법' }] : [],
                visualFlows: {
                  edges:
                    term === '구독'
                      ? [{ node: { id: 'a', product: { name: '노트' }, title: '구독', matchedStep: null } }]
                      : [],
                },
                publicProductCategories: [],
                rankedProducts: [],
                productSearchResults: [],
                searchProducts: [],
                searchProductDiscontinuationNotices: [],
              },
            });
            observer.complete();
          })
      ),
    });
    try {
      await act(async () => {
        render(
          <NextIntlClientProvider locale="ko" messages={ko}>
            <ApolloProvider client={client}>
              <SearchProductPage searchParams={{ query }} />
            </ApolloProvider>
          </NextIntlClientProvider>
        );
      });
      expect(requested).toContain('SearchProductsOnSearchProductList');
      expect(requested.includes('MagazineMatches')).toBe(query.length <= 100);
      expect(requested.includes('FlowMatches')).toBe(query.length <= 100);
      expect(Boolean(screen.queryByText(/100자 이하/))).toBe(query.length > 100);
      expect(Boolean(screen.queryByText('결제 방법'))).toBe(query === '방법');
      expect(Boolean(screen.queryByText('노트 · 구독'))).toBe(query === '구독');
    } finally {
      cleanup();
      client.stop();
    }
  }
);
