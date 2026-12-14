// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AlternativeProductList } from './AlternativeProductList';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const { mockTrack } = vi.hoisted(() => ({ mockTrack: vi.fn() }));
vi.mock('@darun/analytics-client', () => ({
  track: mockTrack,
  AnalyticsEvents: { COMPARE_CTA_CLICKED: 'compare_cta_clicked' },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
  }),
}));

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'ko',
}));

vi.mock('@darun/utils-router', () => ({
  Link: ({ children, href, ...props }: { children: React.ReactNode; href?: string; [key: string]: unknown }) => (
    <a href={href} {...props} data-testid="mock-link">
      {children}
    </a>
  ),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

describe('AlternativeProductList', () => {
  let root: Root | undefined;
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = undefined;
    }
    document.body.replaceChildren();
  });

  it('links a comparable alternative to a comparison with the current product outside the card link', () => {
    const mockAlternatives = [
      {
        id: 'alt-1',
        name: '대안 제품 1',
        slug: 'alt-1-slug',
        summary: '요약 1',
        logoUrl: '/logo1.png',
        tags: [{ id: 'tag-1', name: '태그1' }],
      },
      {
        id: 'alt-2',
        name: '대안 제품 2',
        slug: 'alt-2-slug',
        summary: '요약 2',
        logoUrl: '/logo2.png',
        tags: [],
      },
    ];

    act(() => {
      root?.render(
        <AlternativeProductList.ViewComponent
          slug="base-slug"
          alternatives={mockAlternatives.map(product => ({ product, reason: null, difference: null }))}
          locale="ko"
          comparableIds={['alt-1']}
        />
      );
    });

    const compareLink = container.querySelector<HTMLAnchorElement>('a[href="/ko/compare/base-slug/alt-1-slug"]');
    expect(compareLink).not.toBeNull();
    expect(compareLink?.parentElement?.closest('a')).toBeNull();

    // Keeps the related-card meaning of the compare event: productSlug is the clicked alternative.
    act(() => compareLink?.click());
    expect(mockTrack).toHaveBeenCalledWith('compare_cta_clicked', {
      productSlug: 'alt-1-slug',
      action: 'navigate',
      source: 'related',
      compareCount: 2,
      targetSlug: 'base-slug',
    });

    // An alternative without a shared comparison criterion gets no compare link.
    expect(container.querySelector('a[href="/ko/compare/base-slug/alt-2-slug"]')).toBeNull();
    expect(container.querySelectorAll('a[href^="/ko/compare/"]')).toHaveLength(1);
  });
});
