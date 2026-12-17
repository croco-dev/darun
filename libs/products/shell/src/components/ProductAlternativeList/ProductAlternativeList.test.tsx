// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductAlternativeList } from './ProductAlternativeList';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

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

describe('ProductAlternativeList', () => {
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

  it('links each alternative to a comparison with the current product and folds its features', () => {
    const mockProducts = [
      {
        id: 'prod-1',
        name: '대안 제품 1',
        slug: 'prod-1-slug',
        summary: '요약 1',
        logoUrl: '/logo1.png',
        tags: [{ id: 'tag-1', name: '태그1' }],
        features: [
          {
            id: 'feat-1',
            name: '기능 1',
            emoji: '🌟',
            summary: '요약',
          },
        ],
      },
    ];

    act(() => {
      root?.render(
        <ProductAlternativeList.ViewComponent
          slug="base-slug"
          alternatives={mockProducts.map(product => ({ product, reason: null, difference: null }))}
          locale="ko"
          comparableIds={[mockProducts[0].id]}
          comparisonUnavailable={false}
          failure={undefined}
        />
      );
    });

    const compareLink = container.querySelector('a[href="/ko/compare/base-slug/prod-1-slug"]');
    expect(compareLink).not.toBeNull();
    expect(compareLink?.parentElement?.closest('a')).toBeNull();
    expect(container.querySelector('details')?.open).toBe(false);

    act(() => {
      root?.render(
        <ProductAlternativeList.ViewComponent
          slug="base-slug"
          alternatives={mockProducts.map(product => ({ product, reason: null, difference: null }))}
          locale="ko"
          comparableIds={[]}
          comparisonUnavailable={false}
          failure={undefined}
        />
      );
    });
    // An alternative without a shared comparison criterion gets no compare link.
    expect(container.querySelector('a[href="/ko/compare/base-slug/prod-1-slug"]')).toBeNull();
  });
});
