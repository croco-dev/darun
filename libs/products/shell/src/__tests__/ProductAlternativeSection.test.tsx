// @vitest-environment jsdom

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { ProductAlternativeSection } from '../shells/ProductAlternativeSection/ProductAlternativeSection';

const state = vi.hoisted(() => ({ count: 0, hasMigrationInfo: false }));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${JSON.stringify(values)}` : key,
  useLocale: () => 'ko',
}));
vi.mock('@darun/utils-router', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('@apollo/client/react', () => ({
  useSuspenseQuery: () => ({
    data: {
      productBySlug: {
        alternativeDetails: Array.from({ length: state.count }, (_, index) => ({
          product: { id: `p${index}`, slug: `p${index}` },
          reason: null,
          difference: null,
        })),
      },
    },
    error: undefined,
    refetch: vi.fn(),
  }),
}));
vi.mock('../shells/AlternativeProductSection/useHasMigrationInfo', () => ({
  useHasMigrationInfo: () => state.hasMigrationInfo,
}));
vi.mock('../components', () => ({
  AlternativeProductList: {
    ViewComponent: ({ alternatives }: { alternatives: { product: { id: string; slug: string } }[] }) => (
      <ul>
        {alternatives.map(({ product }) => (
          <li key={product.slug}>{product.slug}</li>
        ))}
      </ul>
    ),
  },
}));

function render(count: number) {
  state.count = count;
  return new DOMParser().parseFromString(renderToStaticMarkup(<ProductAlternativeSection slug="base" />), 'text/html');
}

it.each([0, 2, 5])('offers migration routes from a product with %i alternatives only when details exist', count => {
  const selector = 'a[href="/ko/products/base/alternatives?view=migration"]';
  state.hasMigrationInfo = true;
  expect(render(count).querySelector(selector)?.textContent).toBe('migration.title');
  state.hasMigrationInfo = false;
  expect(render(count).querySelector(selector)).toBeNull();
});

it('shows the first three alternatives and links to the full list only when more exist', () => {
  const many = render(5);
  expect([...many.querySelectorAll('li')].map(item => item.textContent)).toEqual(['p0', 'p1', 'p2']);
  const seeAll = many.querySelector('a[href="/ko/products/base/alternatives"]');
  expect(seeAll?.textContent).toContain('section.moreButtonCount:{"count":5}');

  const three = render(3);
  expect(three.querySelectorAll('li')).toHaveLength(3);
  // The full list would repeat what is already on screen, so the link is left out.
  expect(three.querySelector('a[href="/ko/products/base/alternatives"]')).toBeNull();
});
