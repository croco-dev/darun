// @vitest-environment jsdom
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ko from '../messages/ko.json';

const { search } = vi.hoisted(() => ({ search: { value: '' } }));
vi.mock('@darun/ui-layout', async () => ({
  ...(await import('../../../libs/shared/ui-layout/src/normalizeSearchQuery')),
  Layout: ({ children, hideHeaderSearch }: { children: ReactNode; hideHeaderSearch?: boolean }) => (
    <div data-layout={hideHeaderSearch ? 'without-header-search' : 'with-header-search'}>{children}</div>
  ),
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(search.value) }));

import HomeLoading from '../app/[locale]/(home)/loading';
import ActionsLoading from '../app/[locale]/actions/loading';
import CategoriesLoading from '../app/[locale]/categories/loading';
import FeatureDiscoveryLoading from '../app/[locale]/feature-discovery/loading';
import RecentLoading from '../app/[locale]/recent/loading';
import SearchLoading from '../app/[locale]/search/loading';
import TagLoading from '../app/[locale]/tags/[id]/loading';

function render(Loading: () => ReactNode) {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="ko" messages={ko} timeZone="Asia/Seoul">
      <Loading />
    </NextIntlClientProvider>
  );
  const container = new DOMParser().parseFromString(html, 'text/html').body;
  return container;
}

describe('route loading screens', () => {
  it.each([
    ['/actions', ActionsLoading, 'loading-actions'],
    ['/categories', CategoriesLoading, 'loading-categories'],
    ['/feature-discovery', FeatureDiscoveryLoading, 'loading-feature-discovery'],
    ['/recent', RecentLoading, 'loading-recent'],
    ['/tags/[id]', TagLoading, 'loading-tag'],
  ])('%s opens with its own list frame instead of the home skeleton', (_route, Loading, testId) => {
    const view = render(Loading);
    const main = view.querySelector('main')!;

    expect(main.dataset.testid).toBe(testId);
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(main.getAttribute('aria-label')).toBe('페이지를 불러오는 중입니다');
    expect(main.querySelector('nav[aria-hidden="true"]')).not.toBeNull();
    expect(main.querySelector('section')?.className).toContain('pt-5 pb-12 sm:pt-6 sm:pb-16');
    expect(view.querySelector('[data-layout]')?.getAttribute('data-layout')).toBe('with-header-search');
  });

  it('keeps the header search hidden while the home page loads, as the home page does', () => {
    expect(render(HomeLoading).querySelector('[data-layout]')?.getAttribute('data-layout')).toBe(
      'without-header-search'
    );
  });

  it.each([
    ['', 'loading-search-start', 'without-header-search'],
    ['query=notion', 'loading-search-results', 'with-header-search'],
    ['query=&query=notion', 'loading-search-results', 'with-header-search'],
    ['query=&query=', 'loading-search-start', 'without-header-search'],
  ])('search loading with "%s" matches the search page header', (query, testId, layout) => {
    search.value = query;
    const view = render(SearchLoading);

    expect(view.querySelector('main')?.dataset.testid).toBe(testId);
    expect(view.querySelector('[data-layout]')?.getAttribute('data-layout')).toBe(layout);
  });
});
