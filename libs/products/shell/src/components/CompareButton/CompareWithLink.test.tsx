// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { getCompareListSnapshot, writeCompareList } from './compareList';
import { CompareWithLink } from './CompareWithLink';
import { ComparisonOpened } from './ComparisonOpened';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const { mockTrack } = vi.hoisted(() => ({ mockTrack: vi.fn() }));
vi.mock('@darun/analytics-client', () => ({
  track: mockTrack,
  AnalyticsEvents: { COMPARE_CTA_CLICKED: 'compare_cta_clicked' },
}));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'ko',
}));
vi.mock('@darun/utils-router', () => ({
  // Like the router's link, only a plain click navigates this tab.
  Link: ({ onClick, onNavigate, ...props }: React.ComponentProps<'a'> & { onNavigate?: () => void }) => (
    <a
      {...props}
      onClick={event => {
        onClick?.(event);
        if (!event.metaKey) onNavigate?.();
        event.preventDefault();
      }}
    />
  ),
  usePathname: () => '/ko/compare/craft/notion',
}));

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
  sessionStorage.clear();
});

it('대안 카드에서 비교를 열면 누른 대안을 productSlug로, 보던 상품을 targetSlug로 기록한다', () => {
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  act(() => root.render(<CompareWithLink currentSlug="base-slug" target={{ slug: 'alt-slug', name: '대안' }} />));

  const link = container.querySelector<HTMLAnchorElement>('a[href="/ko/compare/base-slug/alt-slug"]');
  act(() => link?.click());

  expect(mockTrack).toHaveBeenCalledWith('compare_cta_clicked', {
    productSlug: 'alt-slug',
    action: 'navigate',
    source: 'related',
    compareCount: 2,
    targetSlug: 'base-slug',
  });
  act(() => root.unmount());
});

function openFromAlternatives(currentSlug: string, click: MouseEventInit = {}) {
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  act(() => root.render(<CompareWithLink currentSlug={currentSlug} target={{ slug: 'notion', name: 'Notion' }} />));
  act(() => {
    container.querySelector('a')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...click }));
  });
  const selectionBeforeOpening = getCompareListSnapshot();
  act(() => root.render(<ComparisonOpened />));
  act(() => root.unmount());
  return selectionBeforeOpening;
}

it('uses up the added service once its own alternative is compared with it', () => {
  writeCompareList(['craft']);

  expect(openFromAlternatives('craft')).toEqual(['craft']);
  expect(getCompareListSnapshot()).toEqual([]);
});

it.each([
  ['the comparison starts from another service', ['craft'], 'slack', {}],
  ['the comparison opens in a new tab', ['craft'], 'craft', { metaKey: true }],
  ['two services wait for their own comparison', ['craft', 'slack'], 'craft', {}],
])('keeps the selection when %s', (_when, selection, currentSlug, click) => {
  writeCompareList(selection);
  openFromAlternatives(currentSlug, click);

  expect(getCompareListSnapshot()).toEqual(selection);
});
