// @vitest-environment jsdom

import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider, useQuery } from '@apollo/client/react';
import { initPostHog, ProductDetailViewTracker } from '@darun/analytics-client';
import {
  CompactCategoriesForSearchProductListDocument,
  CompactTrendingPreviewForSearchProductListDocument,
} from '@darun/provider-graphql';
import { ToastProvider } from '@darun/ui';
import { mockedMethods } from '@darun/utils-vitest-config/testing';
import posthog from 'posthog-js';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchProductList } from './SearchProductList';
import { useSearchProductList } from './useSearchProductList';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// Every page of the site renders inside the toast provider, which the short compare button reports to.
const createPageRoot = (element: HTMLElement): Root => {
  const pageRoot = createRoot(element);
  return {
    render: node => pageRoot.render(<ToastProvider closeAriaLabel="알림 닫기">{node}</ToastProvider>),
    unmount: () => pageRoot.unmount(),
  };
};

const { countState, navigation } = vi.hoisted(() => ({
  countState: { value: 10 as number | null },
  navigation: { locale: 'ko', searchParams: new URLSearchParams() },
}));

vi.mock('posthog-js', () => ({
  default: {
    init: vi.fn((_key: string, config: { loaded: () => void }) => config.loaded()),
    capture: vi.fn(),
  },
}));

const mockPush = vi.fn();
const mockNavigate = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
  useSearchParams: () => ({
    get: (_key: string) => 'notion',
  }),
}));

vi.mock('@darun/utils-router', () => ({
  Link: ({
    children,
    href,
    onClick,
    ...props
  }: {
    children: React.ReactNode;
    href?: string;
    onClick?: () => void;
    [key: string]: unknown;
  }) => (
    <a href={href} onClick={onClick} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => mockNavigate,
  useSearchParams: () => navigation.searchParams,
}));

vi.mock('next-intl', () => ({
  useLocale: () => navigation.locale,
  useTranslations: () => (key: string, values?: Record<string, string>) => {
    if (key === 'list.empty.noResults') {
      return `'${values?.query}'에 대한 검색 결과가 없습니다.`;
    }
    if (key === 'list.empty.description') {
      return '다른 검색어를 입력하거나 아래 추천 항목을 확인해 보세요.';
    }
    // Vote badges read their label from ProductDetail.voteCount.
    if (key === 'label') {
      return `추천 ${values?.count}`;
    }
    if (key === 'retry') {
      return '추천 수 다시 조회';
    }
    return key;
  },
}));

vi.mock('./useSearchProductList', () => ({
  useSearchDiscontinuationNotices: () => ({ data: { searchProductDiscontinuationNotices: [] }, loading: false }),
  useSearchProductList: vi.fn(),
  useSearchProductListQuery: vi.fn(),
}));

vi.mock('@apollo/client/react', async importOriginal => ({
  ...(await importOriginal<typeof import('@apollo/client/react')>()),
  useQuery: vi.fn(() => ({
    loading: false,
    error: undefined,
    refetch: vi.fn(),
    data: {
      categories: [{ id: '1', slug: 'collaboration', labelKo: '협업툴', labelEn: 'Collaboration' }],
      rankedProducts: [{ id: '100', name: 'Product A', slug: 'product-a', voteCount: countState.value, tags: [] }],
    },
  })),
}));

describe('SearchProductList', () => {
  let root: Root | undefined;
  let client: ApolloClient;
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'test-key');
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_HOST', 'http://localhost');
    initPostHog();
    countState.value = 10;
    navigation.locale = 'ko';
    navigation.searchParams = new URLSearchParams();
    mockedMethods(posthog).capture.mockClear();
    client = new ApolloClient({ cache: new InMemoryCache(), link: ApolloLink.empty() });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createPageRoot(container);
    localStorage?.clear();
    mockPush.mockClear();
    mockNavigate.mockClear();
    vi.mocked(useQuery).mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    if (root) {
      act(() => root?.unmount());
      root = undefined;
    }
    client.stop();
    document.body.replaceChildren();
  });

  it('renders products as search cards', () => {
    const mockProducts = [
      {
        id: '1',
        slug: 'notion',
        name: 'Notion',
        logoUrl: '/logo.png',
        summary: 'All-in-one workspace',
        tags: [{ id: 't1', name: 'Productivity' }],
        coverScreenshot: null,
        match: null,
      },
    ];

    vi.mocked(useSearchProductList).mockReturnValue(mockProducts);

    act(() => {
      root?.render(
        <ApolloProvider client={client}>
          <SearchProductList query="notion" />
        </ApolloProvider>
      );
    });

    const searchCard = container.querySelector('[data-source="search"]');
    expect(searchCard).not.toBeNull();
    expect(useQuery).not.toHaveBeenCalledWith(CompactTrendingPreviewForSearchProductListDocument, expect.anything());
  });

  const searchResult = (coverImageUrl?: string) => ({
    id: '1',
    slug: 'notion',
    name: 'Notion',
    logoUrl: '/logo.png',
    summary: 'All-in-one workspace',
    tags: [],
    coverScreenshot: coverImageUrl ? { id: 's1', imageUrl: coverImageUrl, imageAlt: 'Editor' } : null,
    match: null,
  });
  const renderResults = (query: string) =>
    act(() => {
      root?.render(
        <ApolloProvider client={client}>
          <SearchProductList query={query} />
        </ApolloProvider>
      );
    });
  const categoryLink = () => container.querySelector<HTMLAnchorElement>('a[href="/ko/categories/collaboration"]');

  it.each(['협업툴', ' collaboration '])('links the category that %s names above its results', query => {
    vi.mocked(useSearchProductList).mockReturnValue([searchResult()]);
    renderResults(query);
    expect(container.querySelector('[data-source="search"]')).not.toBeNull();
    const link = categoryLink()!;
    link.addEventListener('click', click => click.preventDefault(), { once: true });
    act(() => link.click());
    expect(mockedMethods(posthog).capture).toHaveBeenCalledExactlyOnceWith('category_chip_clicked', {
      categorySlug: 'collaboration',
      source: 'search-results',
    });
  });

  it('keeps the results without a category link when the query names none or the categories cannot be read', () => {
    vi.mocked(useSearchProductList).mockReturnValue([searchResult()]);
    renderResults('notion');
    expect(categoryLink()).toBeNull();

    vi.mocked(useQuery).mockReturnValueOnce({
      loading: false,
      error: new Error('categories unavailable'),
      data: undefined,
    } as unknown as ReturnType<typeof useQuery>);
    renderResults('협업툴');
    expect(categoryLink()).toBeNull();
    expect(container.querySelector('[data-source="search"]')).not.toBeNull();
  });

  it('leads an "A vs B" query without results to the comparison instead of saying nothing matched', async () => {
    const services: Record<string, unknown[]> = {
      notion: [{ __typename: 'Product', id: 'n', name: 'Notion (노션)', slug: 'notion', logoUrl: '' }],
      craft: [{ __typename: 'Product', id: 'c', name: 'Craft', slug: 'craft', logoUrl: '' }],
    };
    client.setLink(
      new ApolloLink(
        ({ variables }) =>
          new Observable(observer => {
            observer.next({ data: { searchProducts: services[variables.query] ?? [] } });
            observer.complete();
          })
      )
    );
    vi.mocked(useSearchProductList).mockReturnValue([]);
    renderResults('notion vs craft');
    expect(container.textContent).not.toContain('검색 결과가 없습니다');
    await vi.waitFor(() => expect(container.querySelector('a[href="/ko/compare/notion/craft"]')).not.toBeNull());
    expect(container.textContent).not.toContain('검색 결과가 없습니다');
    await vi.waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/ko/compare/notion/craft', { replace: true }));
  });

  it('asks before opening a comparison when a name only resembles a service', async () => {
    mockNavigate.mockClear();
    const services: Record<string, unknown[]> = {
      notion: [{ __typename: 'Product', id: 'n', name: 'Notion (노션)', slug: 'notion', logoUrl: '' }],
      cra: [{ __typename: 'Product', id: 'c', name: 'Craft', slug: 'craft', logoUrl: '' }],
    };
    client.setLink(
      new ApolloLink(
        ({ variables }) =>
          new Observable(observer => {
            observer.next({ data: { searchProducts: services[variables.query] ?? [] } });
            observer.complete();
          })
      )
    );
    vi.mocked(useSearchProductList).mockReturnValue([]);
    renderResults('notion vs cra');
    await vi.waitFor(() => expect(container.querySelector('a[href="/ko/compare/notion/craft"]')).not.toBeNull());
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('says nothing matched when an "A vs B" query names an unknown service', async () => {
    client.setLink(
      new ApolloLink(
        () =>
          new Observable(observer => {
            observer.next({ data: { searchProducts: [] } });
            observer.complete();
          })
      )
    );
    vi.mocked(useSearchProductList).mockReturnValue([]);
    renderResults('notion vs zzz');
    await vi.waitFor(() => expect(container.textContent).toContain('검색 결과가 없습니다'));
  });

  it('offers the screenshot view only when a result has a screenshot to show', () => {
    vi.mocked(useSearchProductList).mockReturnValue([searchResult()]);
    renderResults('git');
    expect(container.querySelector('button[aria-pressed]')).toBeNull();

    vi.mocked(useSearchProductList).mockReturnValue([searchResult(), { ...searchResult('/cover.png'), id: '2' }]);
    renderResults('github');
    act(() => container.querySelector<HTMLButtonElement>('button[aria-pressed="false"]')!.click());
    expect(container.querySelector('img[alt="Editor"]')).not.toBeNull();
    expect(container.textContent).toContain('list.noCoverScreenshot');
  });

  it('leads from an empty search to categories and popular services', () => {
    vi.mocked(useSearchProductList).mockReturnValue([]);

    act(() => {
      root?.render(
        <ApolloProvider client={client}>
          <SearchProductList query="notion" />
        </ApolloProvider>
      );
    });

    expect(container.textContent).toContain('검색 결과가 없습니다');
    expect(container.querySelector('a[href="/ko/categories"]')).not.toBeNull();
    expect(useQuery).toHaveBeenCalledWith(CompactCategoriesForSearchProductListDocument, {
      variables: { first: 50, locale: 'ko' },
    });
    expect(useQuery).toHaveBeenCalledWith(CompactTrendingPreviewForSearchProductListDocument, {
      variables: { first: 3, locale: 'ko' },
      fetchPolicy: 'no-cache',
      context: { queryDeduplication: false },
    });
    expect(container.querySelector('[aria-label="추천 10"]')).not.toBeNull();
  });

  it.each(['ko', 'en'])('records each empty search shortcut and passes product attribution in the %s link', locale => {
    navigation.locale = locale;
    vi.mocked(useSearchProductList).mockReturnValue([]);
    act(() => {
      root?.render(
        <ApolloProvider client={client}>
          <SearchProductList query="notion" />
        </ApolloProvider>
      );
    });

    const shortcuts = [
      [
        '[data-testid="search-empty-categories"] a',
        'category_chip_clicked',
        {
          categorySlug: 'collaboration',
          source: 'empty-grid',
        },
      ],
      [
        'a[data-source="search-empty"]',
        'ranked_product_clicked',
        {
          productSlug: 'product-a',
          source: 'search-empty-trending',
        },
      ],
    ] as const;
    for (const [selector, event, properties] of shortcuts) {
      const link = container.querySelector<HTMLAnchorElement>(selector)!;
      for (const [type, button] of [
        ['click', 0],
        ['auxclick', 1],
      ] as const) {
        mockedMethods(posthog).capture.mockClear();
        link.addEventListener(type, click => click.preventDefault(), { once: true });
        act(() => link.dispatchEvent(new MouseEvent(type, { button, bubbles: true, cancelable: true })));
        expect
          .soft(mockedMethods(posthog).capture, `${selector} ${type}`)
          .toHaveBeenCalledExactlyOnceWith(event, properties);
      }
      mockedMethods(posthog).capture.mockClear();
      act(() => link.dispatchEvent(new MouseEvent('auxclick', { button: 2, bubbles: true })));
      expect(mockedMethods(posthog).capture).not.toHaveBeenCalled();
    }

    const productLink = container.querySelector<HTMLAnchorElement>('a[data-source="search-empty"]')!;
    const href = new URL(productLink.href);
    expect(href.pathname).toBe(`/${locale}/products/product-a`);
    navigation.searchParams = href.searchParams;
    mockedMethods(posthog).capture.mockClear();
    act(() => root?.render(<ProductDetailViewTracker key="recommended" productSlug="product-a" />));
    expect.soft(mockedMethods(posthog).capture).toHaveBeenCalledExactlyOnceWith('product_detail_viewed', {
      productSlug: 'product-a',
      source: 'empty-stripe',
    });

    navigation.searchParams = new URLSearchParams();
    mockedMethods(posthog).capture.mockClear();
    act(() => root?.render(<ProductDetailViewTracker key="direct" productSlug="product-a" />));
    expect(mockedMethods(posthog).capture).toHaveBeenCalledExactlyOnceWith('product_detail_viewed', {
      productSlug: 'product-a',
      source: 'direct',
    });
  });

  it('retries a recommended product count without recording a product navigation', async () => {
    countState.value = null;
    vi.mocked(useSearchProductList).mockReturnValue([]);
    await act(async () =>
      root?.render(
        <ApolloProvider client={client}>
          <SearchProductList query="notion" />
        </ApolloProvider>
      )
    );
    const retry = Array.from(container.querySelectorAll('button')).find(
      button => (button.getAttribute('aria-label') ?? button.textContent) === '추천 수 다시 조회'
    );
    expect(retry).toBeDefined();
    await act(async () => retry!.click());
    expect(mockedMethods(posthog).capture).not.toHaveBeenCalled();
  });
});
