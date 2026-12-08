// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { CompareWithLink } from './CompareWithLink';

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
  Link: ({ children, href, ...props }: { children: React.ReactNode; href?: string; [key: string]: unknown }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

afterEach(() => document.body.replaceChildren());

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
