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
        features: [
          {
            id: 'feat-1',
            name: '기능 1',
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
          base={{ features: [] }}
          locale="ko"
          failure={undefined}
        />
      );
    });

    const compareLink = container.querySelector('a[href="/ko/compare/base-slug/prod-1-slug"]');
    expect(compareLink).not.toBeNull();
    expect(compareLink?.parentElement?.closest('a')).toBeNull();
    expect(container.querySelector('details')?.open).toBe(false);
  });

  it('offers a comparison only when either side has registered features to line up', () => {
    const bare = { id: 'prod-2', name: '대안 제품 2', slug: 'prod-2-slug', summary: '', logoUrl: '', features: [] };
    const render = (baseFeatures: { id: string }[]) =>
      act(() => {
        root?.render(
          <ProductAlternativeList.ViewComponent
            slug="base-slug"
            alternatives={[{ product: bare, reason: null, difference: null }]}
            base={{ features: baseFeatures }}
            locale="ko"
            failure={undefined}
          />
        );
      });

    render([]);
    expect(container.querySelector('a[href="/ko/compare/base-slug/prod-2-slug"]')).toBeNull();

    render([{ id: 'base-feature' }]);
    expect(container.querySelector('a[href="/ko/compare/base-slug/prod-2-slug"]')).not.toBeNull();
  });
});
