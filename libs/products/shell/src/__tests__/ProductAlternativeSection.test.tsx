// @vitest-environment jsdom

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { ProductAlternativeSection } from '../shells/ProductAlternativeSection/ProductAlternativeSection';

const state = vi.hoisted(() => ({ count: 0, comparableIds: [] as string[], comparisonFailed: false }));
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
  useQuery: () =>
    state.comparisonFailed
      ? { data: undefined, error: new Error('comparison criteria unavailable') }
      : { data: { productBySlug: { comparableAlternativeIds: state.comparableIds } }, error: undefined },
}));
vi.mock('../components', () => ({
  AlternativeProductList: {
    ViewComponent: ({
      alternatives,
      comparableIds,
    }: {
      alternatives: { product: { id: string; slug: string } }[];
      comparableIds?: readonly string[];
    }) => (
      <ul>
        {alternatives.map(({ product }) => (
          <li key={product.slug} data-comparable={comparableIds?.includes(product.id) ?? false}>
            {product.slug}
          </li>
        ))}
      </ul>
    ),
  },
}));

function render(count: number) {
  state.count = count;
  return new DOMParser().parseFromString(renderToStaticMarkup(<ProductAlternativeSection slug="base" />), 'text/html');
}

it.each([0, 2, 5])('offers migration routes from a product with %i alternatives', count => {
  expect(render(count).querySelector('a[href="/ko/products/base/alternatives?view=migration"]')?.textContent).toBe(
    'migration.title'
  );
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

it('passes the alternatives sharing a comparison criterion to the list and explains when they cannot be read', () => {
  state.comparableIds = ['p1'];
  state.comparisonFailed = false;
  const read = render(3);
  expect([...read.querySelectorAll('li')].map(item => item.getAttribute('data-comparable'))).toEqual([
    'false',
    'true',
    'false',
  ]);
  expect(read.querySelector('output')).toBeNull();

  state.comparisonFailed = true;
  const failed = render(3);
  expect(failed.querySelectorAll('li[data-comparable="true"]')).toHaveLength(0);
  expect(failed.querySelector('output')?.textContent).toBe('list.comparisonUnavailable');
  state.comparisonFailed = false;
  state.comparableIds = [];
});
