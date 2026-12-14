// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { alternativeCardClassName } from '../components/AlternativeProductList/AlternativeProductList';
import { ProductSectionSkeleton } from '../components/ProductSectionContent';
import { FeatureItem } from '../uis';

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key, useLocale: () => 'ko' }));

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html').body;
const classesOf = (element: Element | null | undefined) => new Set(element?.className.split(/\s+/));

it('draws each feature placeholder with the same flat card frame as a loaded feature', () => {
  const placeholder = parse(renderToStaticMarkup(<ProductSectionSkeleton kind="features" />)).querySelector(
    '.rounded-card'
  );
  const feature = parse(
    renderToStaticMarkup(<FeatureItem name="Export" emoji="📦" description="CSV" />)
  ).firstElementChild;

  expect(classesOf(placeholder)).toEqual(classesOf(feature));
  expect(placeholder?.className).not.toContain('shadow-card');
});

it('draws each alternative placeholder with the loaded card frame and the link to every alternative', () => {
  const view = parse(renderToStaticMarkup(<ProductSectionSkeleton kind="alternatives" />));
  const cards = view.querySelectorAll('.rounded-card-lg');
  const frame = [
    'rounded-card-lg',
    'border',
    'border-border',
    'bg-background',
    'shadow-card',
    'p-4',
    'sm:p-5',
    'gap-3.5',
  ];

  expect(cards).toHaveLength(2);
  for (const name of frame) {
    expect(alternativeCardClassName.split(' ')).toContain(name);
    expect(cards[0].classList.contains(name)).toBe(true);
  }
  expect(view.querySelector('.justify-center > *')).not.toBeNull();
});
