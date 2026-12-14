import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({ useLocale: () => 'ko', useTranslations: () => (key: string) => key }));
vi.mock('@darun/ui-layout', () => ({ Layout: ({ children }: { children: ReactNode }) => children }));
vi.mock('@darun/analytics-client', () => ({ ProductDetailViewTracker: () => null }));
vi.mock('@darun/products-shell', () => {
  const section = (id: string) => () => <section id={id} />;
  return {
    CompareTray: () => null,
    ProductSummary: () => <header data-testid="summary" />,
    ProductTocSection: () => <nav data-testid="toc" />,
    ProductDetailFeatureSection: section('features'),
    ProductAlternativeSection: section('alternatives'),
    ProductDescriptionSection: section('description'),
    ProductPhotoSection: section('screenshot'),
    ProductDetailCompanySection: section('company-info'),
  };
});

import { ProductDetailPage } from '../../../libs/pages/shell/src/ProductDetailPage';

it('reads summary, features, alternatives, the editorial description, then the operating company', () => {
  const markup = renderToStaticMarkup(
    <ProductDetailPage params={{ slug: 'paper' }} productName="Paper" relatedMagazines={<section id="magazines" />} />
  );

  expect(markup.indexOf('data-testid="summary"')).toBeLessThan(markup.indexOf('id="features"'));
  // The table of contents lists `#detail-content section[id]` in document order, so it follows the same order.
  const sections = [...markup.matchAll(/<section id="([^"]+)"/g)].map(([, id]) => id);
  expect(sections).toEqual(['features', 'alternatives', 'description', 'screenshot', 'magazines', 'company-info']);
});
