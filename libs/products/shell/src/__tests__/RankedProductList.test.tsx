// @vitest-environment jsdom

import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { ToastProvider } from '@darun/ui';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RankedProductList } from '../components/RankedProductList/RankedProductList';
import { useRankedProductList } from '../components/RankedProductList/useRankedProductList';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// Every page of the site renders inside the toast provider, which the short compare button reports to.
const createPageRoot = (element: HTMLElement): Root => {
  const pageRoot = createRoot(element);
  return {
    render: node => pageRoot.render(<ToastProvider closeAriaLabel="알림 닫기">{node}</ToastProvider>),
    unmount: () => pageRoot.unmount(),
  };
};

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => {
    if (key === 'empty.title') return '집계된 랭킹 서비스가 없습니다';
    if (key === 'empty.description')
      return '아직 투표가 집계된 서비스가 없습니다. 다양한 서비스를 탐색하고 첫 번째 표를 남겨보세요!';
    if (key === 'empty.button') return '서비스 둘러보기';
    return key;
  },
  useLocale: () => 'ko',
}));

vi.mock('@darun/utils-structure-react', () => ({
  bind: (
    hook: (props: Record<string, unknown>) => Record<string, unknown>,
    component: (props: Record<string, unknown>) => React.ReactNode
  ) => {
    return (props: Record<string, unknown>) => {
      const hookData = hook(props);
      return component({ ...props, ...hookData });
    };
  },
}));

vi.mock('@darun/analytics-client', () => ({
  track: vi.fn(),
  AnalyticsEvents: { RANKED_PRODUCT_CLICKED: 'ranked_product_clicked' },
}));

vi.mock('@darun/utils-router', () => ({
  Link: ({ children, href, onClick }: { children: React.ReactNode; href?: string; onClick?: () => void }) => (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  ),
}));

vi.mock('../components/RankedProductList/useRankedProductList', () => ({
  useRankedProductList: vi.fn(),
}));

vi.mock('../uis', () => ({
  RankBadge: ({ rank }: { rank: number }) => <span data-testid="rank">{rank}</span>,
  VoteCountBadge: ({ count }: { count: number }) => <div data-testid="vote-count">{count}</div>,
}));

const mockProducts = [
  {
    id: '1',
    slug: 'notion',
    name: 'Notion',
    logoUrl: '/logo1.png',
    summary: 'All-in-one',
    voteCount: 100,
    tags: [],
  },
  {
    id: '2',
    slug: 'figma',
    name: 'Figma',
    logoUrl: '/logo2.png',
    summary: 'Design tool',
    voteCount: 80,
    tags: [],
  },
];

describe('RankedProductList', () => {
  let root: Root | undefined;
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createPageRoot(container);
    vi.mocked(useRankedProductList).mockReturnValue({
      products: mockProducts,
      locale: 'ko',
    });
  });

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = undefined;
    }
    document.body.replaceChildren();
  });

  it('상품 목록을 1-based 순위와 함께 렌더링한다', () => {
    act(() => {
      root?.render(
        <ApolloProvider client={new ApolloClient({ cache: new InMemoryCache(), link: ApolloLink.empty() })}>
          <RankedProductList />
        </ApolloProvider>
      );
    });

    const items = container.querySelectorAll('ol > li');
    expect(items).toHaveLength(2);
    expect(items[0]?.querySelector('h2')?.textContent).toBe('Notion');
    expect(items[1]?.querySelector('h2')?.textContent).toBe('Figma');
    expect([...container.querySelectorAll('[data-testid="rank"]')].map(rank => rank.textContent)).toEqual(['1', '2']);
  });

  it('종합 순위 행은 순위와 어긋나 보이는 추천 수를 보이지 않는다', () => {
    act(() => {
      root?.render(
        <ApolloProvider client={new ApolloClient({ cache: new InMemoryCache(), link: ApolloLink.empty() })}>
          <RankedProductList />
        </ApolloProvider>
      );
    });

    expect(container.querySelectorAll('[data-testid="vote-count"]')).toHaveLength(0);
    expect(container.textContent).not.toContain('100');
  });

  it('각 상품 링크가 /{locale}/products/{slug}?from=trending 경로를 가진다', () => {
    act(() => {
      root?.render(
        <ApolloProvider client={new ApolloClient({ cache: new InMemoryCache(), link: ApolloLink.empty() })}>
          <RankedProductList />
        </ApolloProvider>
      );
    });

    const links = container.querySelectorAll('a');
    expect(links[0]?.getAttribute('href')).toBe('/ko/products/notion?from=trending');
    expect(links[1]?.getAttribute('href')).toBe('/ko/products/figma?from=trending');
  });

  it('빈 목록이면 빈 상태 안내 UI를 렌더링한다', () => {
    vi.mocked(useRankedProductList).mockReturnValue({
      products: [],
      locale: 'ko',
    });

    act(() => {
      root?.render(
        <ApolloProvider client={new ApolloClient({ cache: new InMemoryCache(), link: ApolloLink.empty() })}>
          <RankedProductList />
        </ApolloProvider>
      );
    });

    expect(container.querySelectorAll('li')).toHaveLength(0);
    expect(container.textContent).toContain('집계된 랭킹 서비스가 없습니다');
  });
});
