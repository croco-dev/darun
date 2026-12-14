import type { DocumentNode } from '@apollo/client';
import { createTranslator } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { prerender } from 'react-dom/static';
import { expect, it, vi } from 'vitest';
import ComparePage from '../app/[locale]/compare/[slug1]/[slug2]/page';
import en from '../messages/en.json';
import ko from '../messages/ko.json';

const product1 = {
  id: '1',
  slug: 'studio',
  name: 'Studio',
  summary: 'Plans releases',
  tags: [{ id: 't1', name: 'Design' }],
  ownedCompany: { name: 'Studio Inc.' } as { name: string } | null,
  voteCount: 2,
};
const product2 = {
  id: '2',
  slug: 'workshop',
  name: 'Workshop',
  summary: null,
  tags: [],
  ownedCompany: null,
  voteCount: 7,
};

type Column = {
  links: { id: string; link: string; role: string | null }[];
  features: { id: string; name: string; summary: string | null }[];
  alternativeDetails: {
    product: { id: string; name: string; slug: string; logoUrl?: string | null; summary?: string | null };
  }[];
};
const featureComparison: { current: unknown } = { current: [] };
const emptyColumn: Column = { links: [], features: [], alternativeDetails: [] };
const columns: Record<string, Column> = {};

vi.mock('../app/getServerClient', () => ({
  getClient: () => ({
    query: async ({ query, variables }: { query: DocumentNode; variables: Record<string, string> }) => {
      const operation = query.definitions[0];
      const name = operation.kind === 'OperationDefinition' ? operation.name?.value : undefined;
      if (name === 'ProductComparisonColumn')
        return { data: { productBySlug: columns[variables.slug] ?? emptyColumn } };
      if (name === 'ProductFeaturesForComparison') {
        if (featureComparison.current instanceof Error) throw featureComparison.current;
        return {
          data: { first: { featureComparison: featureComparison.current }, second: { featureComparison: [] } },
        };
      }
      return { data: { product1, product2 } };
    },
  }),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale }: { locale: 'ko' | 'en' }) =>
    createTranslator({
      locale,
      messages: locale === 'ko' ? ko : en,
      namespace: 'Compare',
    }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@darun/ui-layout', () => ({
  Layout: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@darun/products-shell', () => ({
  compareProductHref: (locale: string, first: string, second: string) => `/${locale}/compare/${first}/${second}`,
  getLocalizedTag: (tag: string) => tag,
  DisclosureMenu: ({ trigger, children }: { trigger: ReactNode; children: ReactNode }) => (
    <div>
      <button type="button">{trigger}</button>
      <div hidden>{children}</div>
    </div>
  ),
  disclosureMenuItemClassName: '',
}));

const rowHeaders = (markup: string) =>
  [...markup.matchAll(/<th[^>]*scope="row"[^>]*><span[^>]*>([^<]+)/g)].map(([, name]) => name);

it.each([
  ['ko', '상세 비교표', ['설명', '추천 수', '회사', '태그']],
  ['en', 'Detailed comparison', ['Overview', 'Upvotes', 'Company', 'Tags']],
] as const)('renders a named %s table and localized headers in the server HTML', async (locale, title, rowNames) => {
  const markup = renderToStaticMarkup(
    await ComparePage({
      params: Promise.resolve({
        locale,
        slug1: product1.slug,
        slug2: product2.slug,
      }),
    })
  );

  expect(markup).toMatch(new RegExp(`<table[^>]*aria-label="[^"]+${title}"`));
  const columns = [...markup.matchAll(/<th[^>]*scope="col"[^>]*>(.*?)<\/th>/g)].map(
    ([, content]) => content.match(/<span[^>]*>([^<]+)<\/span><\/a>$/)?.[1]
  );
  expect(columns).toEqual([product1.name, product2.name]);
  expect(rowHeaders(markup)).toEqual(rowNames);
  // The page heading stays short; the column headers carry the service names.
  expect(markup).toMatch(new RegExp(`<h1[^>]*>${locale === 'ko' ? '서비스 비교' : 'Compare services'}</h1>`));
});

it('leaves out rows where neither product has a value', async () => {
  const markup = renderToStaticMarkup(
    await ComparePage({
      params: Promise.resolve({ locale: 'en', slug1: product1.slug, slug2: product2.slug }),
    })
  );
  expect(rowHeaders(markup)).not.toContain('Service Name');
  product1.ownedCompany = null;
  const withoutCompany = renderToStaticMarkup(
    await ComparePage({
      params: Promise.resolve({ locale: 'en', slug1: product1.slug, slug2: product2.slug }),
    })
  );
  expect(withoutCompany).not.toContain('>Company<');
});

it('compares registered features without a criterion and offers each column its own alternatives', async () => {
  columns[product1.slug] = {
    links: [
      { id: 'l0', link: 'https://docs.studio.example', role: 'documentation' },
      { id: 'l1', link: 'https://studio.example', role: 'official' },
    ],
    features: [{ id: 'f1', name: 'Release calendar', summary: null }],
    alternativeDetails: [
      { product: { id: '2', name: 'Workshop', slug: 'workshop' } },
      { product: { id: '3', name: 'Atelier', slug: 'atelier' } },
    ],
  };
  columns[product2.slug] = {
    links: [],
    features: [],
    alternativeDetails: [{ product: { id: '4', name: 'Foundry', slug: 'foundry' } }],
  };

  // Column details stream behind Suspense, so wait for every boundary.
  const { prelude } = await prerender(
    await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: product2.slug }) })
  );
  const markup = await new Response(prelude).text();

  expect(rowHeaders(markup)).toContain('기능');
  expect(markup).toMatch(/data-testid="compare-row-registered-features-1"[^>]*>.*Release calendar/);
  expect(markup).toMatch(/data-testid="compare-row-registered-features-2"[^>]*><span[^>]*>—<\/span>/);

  expect(markup).toMatch(/<a[^>]*href="https:\/\/studio\.example"[^>]*>공식 사이트/);
  // A documentation link is not presented as the official site.
  expect(markup).not.toContain('docs.studio.example');
  expect(markup.match(/다른 서비스로 바꾸기/g)).toHaveLength(2);
  // The first column swaps its own service and keeps the second; the current pair is never offered.
  expect(markup).toContain('href="/ko/compare/atelier/workshop"');
  expect(markup).toContain('href="/ko/compare/studio/foundry"');
  expect(markup).not.toContain('href="/ko/compare/workshop/workshop"');

  expect(markup).toMatch(/data-testid="compare-row-vote-count-1"[^>]*><span class="tabular-nums">2<\/span>/);
  expect(markup).toMatch(/data-testid="compare-row-vote-count-2"[^>]*><span class="tabular-nums font-bold">7<\/span>/);
  delete columns[product1.slug];
  delete columns[product2.slug];
});

it('puts criterion rows first, then other features, overview and upvotes, and folds the tag row', async () => {
  featureComparison.current = [
    {
      criterionId: 'history',
      label: '버전 기록',
      definition: '이전 상태 확인',
      features: [{ id: 'f1', name: 'Release calendar', summary: null }],
    },
  ];
  columns[product1.slug] = {
    links: [],
    features: [
      { id: 'f1', name: 'Release calendar', summary: null },
      { id: 'f2', name: 'Roadmap', summary: null },
    ],
    alternativeDetails: [],
  };
  columns[product2.slug] = {
    links: [],
    features: [{ id: 'f3', name: 'Board', summary: null }],
    alternativeDetails: [],
  };
  product1.ownedCompany = null;
  product1.summary = 'A long overview '.repeat(8);
  try {
    const { prelude } = await prerender(
      await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: product2.slug }) })
    );
    const markup = await new Response(prelude).text();

    expect(rowHeaders(markup)).toEqual(['버전 기록', '그 밖의 기능', '설명', '추천 수', '태그']);
    expect(markup).toMatch(/data-testid="compare-row-feature-history-2"[^>]*><span[^>]*>등록된 기능 없음<\/span>/);
    // Only the long overview row and the tag row get a fold button; the tag cells start closed.
    expect(markup.match(/aria-expanded="false"/g)).toHaveLength(2);
    expect(markup).toMatch(/<td[^>]*hidden=""[^>]*>.*?data-testid="compare-row-tags-1"/);
    expect(markup).toContain('line-clamp-3');
    // Each cell holds only its value; the column position, not a repeated name chip, identifies the service.
    expect(markup).not.toMatch(/<td[^>]*>\s*<span[^>]*>Studio<\/span>/);
    expect(markup).toMatch(/<tr role="row" class="grid grid-cols-2 /);
  } finally {
    featureComparison.current = [];
    product1.summary = 'Plans releases';
    product1.ownedCompany = { name: 'Studio Inc.' };
    delete columns[product1.slug];
    delete columns[product2.slug];
  }
});

it('shows a retryable error where the feature rows would be when the feature comparison cannot be read', async () => {
  featureComparison.current = new Error('features unavailable');
  try {
    const markup = renderToStaticMarkup(
      await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: product2.slug }) })
    );
    const body = markup.slice(markup.indexOf('<tbody'));

    expect(body.indexOf('기능 비교를 불러오지 못했습니다.')).toBeGreaterThan(-1);
    expect(body.indexOf('기능 비교를 불러오지 못했습니다.')).toBeLessThan(body.indexOf('scope="row"'));
    expect(body).toMatch(/<button[^>]*>다시 시도<\/button>/);
  } finally {
    featureComparison.current = [];
  }
});
