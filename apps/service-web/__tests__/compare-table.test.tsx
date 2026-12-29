import type { DocumentNode } from '@apollo/client';
import { createTranslator } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { prerender } from 'react-dom/static';
import { expect, it, vi } from 'vitest';
import ComparePage, { generateMetadata } from '../app/[locale]/compare/[slug1]/[slug2]/page';
import en from '../messages/en.json';
import ko from '../messages/ko.json';

const product1 = {
  id: '1',
  slug: 'studio',
  name: 'Studio',
  summary: 'Plans releases',
  tags: [{ id: 't1', name: 'Design' }],
  ownedCompany: { name: 'Studio Inc.' } as { name: string } | null,
  voteCount: 2 as number | null,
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
  description?: string;
  links: { id: string; link: string; role: string | null }[];
  features: { id: string; name: string; summary: string | null }[];
};
type Alternatives = {
  alternativeDetails: {
    product: {
      id: string;
      name: string;
      slug: string;
      logoUrl?: string | null;
      summary?: string | null;
      features: { id: string }[];
    };
  }[];
};
const featureComparison: { current: unknown } = { current: [] };
const secondFeatureComparison: { current: unknown } = { current: [] };
const emptyColumn: Column = { links: [], features: [] };
const columns: Record<string, Column | Error> = {};
const originals: Record<string, Column['features'] | Error> = {};
const originalDescriptions: Record<string, string> = {};
const originalReads: string[] = [];
const alternatives: Record<string, Alternatives | Error> = {};
const unknownSecond = { current: false };
const sameProduct = { current: false };

vi.mock('../app/getServerClient', () => ({
  getClient: () => ({
    query: async ({ query, variables }: { query: DocumentNode; variables: Record<string, string> }) => {
      const operation = query.definitions[0];
      const name = operation.kind === 'OperationDefinition' ? operation.name?.value : undefined;
      if (name === 'ProductComparisonColumn') {
        const column = columns[variables.slug];
        if (column instanceof Error) throw column;
        return { data: { productBySlug: column ?? emptyColumn } };
      }
      if (name === 'ComparedFeatureOriginals') {
        originalReads.push(`${variables.slug}/${variables.locale}`);
        const features = originals[variables.slug];
        if (features instanceof Error) throw features;
        const description = originalDescriptions[variables.slug] ?? null;
        return { data: { productBySlug: { description, features: features ?? [] } } };
      }
      if (name === 'ComparableProductAlternatives') {
        const candidates = alternatives[variables.slug];
        if (candidates instanceof Error) throw candidates;
        return { data: { productBySlug: candidates ?? { alternativeDetails: [] } } };
      }
      if (name === 'ProductFeaturesForComparison') {
        if (featureComparison.current instanceof Error) throw featureComparison.current;
        return {
          data: {
            first: { featureComparison: featureComparison.current },
            second: { featureComparison: secondFeatureComparison.current },
          },
        };
      }
      if (sameProduct.current) return { data: { product1, product2: { ...product1 } } };
      return { data: { product1, product2: unknownSecond.current ? null : product2 } };
    },
  }),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale, namespace }: { locale: 'ko' | 'en'; namespace: string }) =>
    createTranslator({
      locale,
      messages: locale === 'ko' ? ko : en,
      namespace: namespace as 'Compare',
    }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('@darun/ui-layout', () => ({
  Layout: ({ children }: { children: ReactNode }) => children,
  SUBMIT_FORM_URL: 'https://forms.example/submit',
}));
vi.mock('@darun/products-shell', async () => ({
  compareProductHref: (locale: string, first: string, second: string) => `/${locale}/compare/${first}/${second}`,
  ComparisonOpened: () => <i data-comparison-opened="" />,
  getLocalizedTag: (tag: string) => tag,
  hasFeaturesToCompare: (await import('../../../libs/products/shell/src/utils/compareProductHref'))
    .hasFeaturesToCompare,
}));

// Inline every resolved boundary so the markup reads in the order the browser shows it.
async function prerenderAll(page: Awaited<ReturnType<typeof ComparePage>>) {
  const { prelude } = await prerender(page, { progressiveChunkSize: Number.POSITIVE_INFINITY });
  return new Response(prelude).text();
}

const rowHeaders = (markup: string) =>
  [...markup.matchAll(/<th[^>]*scope="row"[^>]*><span[^>]*>([^<]+)/g)].map(([, name]) => name);

it.each([
  ['ko', '상세 비교표', ['설명', '회사', '추천 수', '태그']],
  ['en', 'Detailed comparison', ['Overview', 'Company', 'Upvotes', 'Tags']],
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
    ([, content]) => content.match(/<span[^>]*>([^<]+)<\/span><\/a>/)?.[1]
  );
  expect(columns).toEqual([product1.name, product2.name]);
  expect(rowHeaders(markup)).toEqual(rowNames);
  // The page heading names both services so the tab, the heading and a shared link say what is compared.
  expect(markup).toMatch(
    new RegExp(`<h1[^>]*>${locale === 'ko' ? 'Studio vs Workshop 비교' : 'Studio vs Workshop'}[^<]*</h1>`)
  );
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
  };
  columns[product2.slug] = { links: [], features: [] };
  alternatives[product1.slug] = {
    alternativeDetails: [
      { product: { id: '2', name: 'Workshop', slug: 'workshop', features: [] } },
      { product: { id: '3', name: 'Atelier', slug: 'atelier', features: [{ id: 'f3' }] } },
      { product: { id: '5', name: 'Kiln', slug: 'kiln', features: [{ id: 'f5' }] } },
      { product: { id: '6', name: 'Clay', slug: 'clay', features: [] } },
    ],
  };
  alternatives[product2.slug] = {
    alternativeDetails: [{ product: { id: '4', name: 'Foundry', slug: 'foundry', features: [] } }],
  };

  // Column details stream behind Suspense, so wait for every boundary.
  const markup = await prerenderAll(
    await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: product2.slug }) })
  );

  expect(rowHeaders(markup)).toContain('기능');
  expect(markup).toMatch(/data-testid="compare-row-registered-features-1"[^>]*>.*Release calendar/);
  expect(markup).toMatch(/data-testid="compare-row-registered-features-2"[^>]*><span[^>]*>등록된 기능 없음<\/span>/);

  expect(markup).toMatch(/<a[^>]*href="https:\/\/studio\.example"[^>]*>공식 사이트/);
  // A documentation link is not presented as the official site.
  expect(markup).not.toContain('docs.studio.example');
  expect(markup.match(/다른 서비스로 바꾸기/g)).toHaveLength(2);
  // The first column swaps its own service and keeps the second; the current pair is never offered.
  expect(markup).toContain('href="/ko/compare/atelier/workshop"');
  expect(markup).toContain('href="/ko/compare/studio/foundry"');
  expect(markup).not.toContain('href="/ko/compare/workshop/workshop"');
  // A pick is offered when it or the column that stays has registered features to line up.
  expect(markup).toContain('href="/ko/compare/kiln/workshop"');
  expect(markup).not.toContain('href="/ko/compare/clay/workshop"');

  expect(markup).toMatch(/data-testid="compare-row-vote-count-1"[^>]*><span class="tabular-nums">2<\/span>/);
  expect(markup).toMatch(/data-testid="compare-row-vote-count-2"[^>]*><span class="tabular-nums">7<\/span>/);
  delete columns[product1.slug];
  delete columns[product2.slug];
  delete alternatives[product1.slug];
  delete alternatives[product2.slug];
});

it('uses up the compare selection only on a page that shows both services', async () => {
  const markup = await prerenderAll(
    await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: product2.slug }) })
  );

  expect(markup).toContain('data-comparison-opened');
});

it('leads a comparison with one unknown service to the known service’s alternatives', async () => {
  unknownSecond.current = true;
  try {
    const markup = await prerenderAll(
      await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: 'obsidian' }) })
    );

    expect(markup).toContain('‘obsidian’ 서비스는 아직 등록되지 않았습니다.');
    expect(markup).toMatch(/<a[^>]*href="\/ko\/products\/studio\/alternatives"[^>]*>Studio 대안 보기<\/a>/);
    expect(markup).toMatch(/<a[^>]*href="https:\/\/forms.example\/submit"[^>]*>등록 제보하기<\/a>/);
    expect(markup).not.toContain('<table');
    expect(markup).not.toContain('data-comparison-opened');
  } finally {
    unknownSecond.current = false;
  }
});

it.each([
  ['ko', 'studio', 'studio', 'Studio 대안 보기', '서로 다른 서비스를 골라 주세요 - 다른'],
  ['en', 'studio', 'studio-previous-address', 'See Studio alternatives', 'Pick a different service to compare - Darun'],
])(
  'leads a %s comparison of one service at /%s/%s to its alternatives',
  async (locale, slug1, slug2, action, title) => {
    sameProduct.current = true;
    try {
      const markup = await prerenderAll(await ComparePage({ params: Promise.resolve({ locale, slug1, slug2 }) }));

      const metadata = await generateMetadata({ params: Promise.resolve({ locale, slug1, slug2 }) });
      expect(metadata.title).toBe(title);
      expect(metadata.description).toContain('‘Studio’');
      expect(metadata.openGraph).toMatchObject({ title, description: metadata.description });
      expect(markup).not.toContain('<table');
      expect(markup).not.toContain('/shortlist/');
      expect(markup).toContain('‘Studio’');
      expect(markup).toMatch(new RegExp(`<a[^>]*href="/${locale}/products/studio/alternatives"[^>]*>${action}</a>`));
    } finally {
      sameProduct.current = false;
    }
  }
);

it('puts features with the same name in one row and lists the rest under the service that has them', async () => {
  columns[product1.slug] = {
    links: [],
    features: [
      { id: 'a1', name: 'Share', summary: 'Share pages with the team' },
      { id: 'a2', name: 'Release calendar', summary: null },
      { id: 'a3', name: 'AI', summary: null },
    ],
  };
  columns[product2.slug] = {
    links: [],
    features: [
      { id: 'b1', name: 'ai', summary: 'Drafts documents' },
      { id: 'b2', name: ' share ', summary: 'Share spaces' },
      { id: 'b3', name: 'Whiteboard', summary: null },
    ],
  };
  try {
    const markup = await prerenderAll(
      await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: product2.slug }) })
    );

    // Pairs follow the first service's order, and a name match ignores case and spacing.
    expect(rowHeaders(markup).slice(0, 3)).toEqual([
      '한쪽에만 등록된 기능',
      '둘 다 있는 기능 · Share',
      '둘 다 있는 기능 · AI',
    ]);
    expect(markup).toMatch(/data-testid="compare-row-shared-feature-a1-1"[^>]*>Share pages with the team</);
    expect(markup).toMatch(/data-testid="compare-row-shared-feature-a1-2"[^>]*>Share spaces</);
    // A paired feature without a summary still reads as present, not as a missing value.
    expect(markup).toMatch(/data-testid="compare-row-shared-feature-a3-1"[^>]*>있음</);
    expect(markup).toMatch(/data-testid="compare-row-registered-features-1"[^>]*>.*Release calendar/);
    expect(markup).toMatch(/data-testid="compare-row-registered-features-2"[^>]*>.*Whiteboard/);
    const oneSided = markup.slice(
      markup.indexOf('compare-row-registered-features-1'),
      markup.indexOf('compare-field-shared-feature-a1')
    );
    expect(oneSided).not.toMatch(/share/i);
  } finally {
    delete columns[product1.slug];
    delete columns[product2.slug];
  }
});

it('does not call a feature one-sided when a criterion row already shows it for the other service', async () => {
  featureComparison.current = [
    {
      criterionId: 'c1',
      label: '협업',
      definition: '함께 쓰기',
      features: [{ id: 'a1', name: 'Share', summary: null }],
    },
  ];
  columns[product1.slug] = { links: [], features: [{ id: 'a1', name: 'Share', summary: null }] };
  columns[product2.slug] = { links: [], features: [{ id: 'b1', name: 'share', summary: 'Share spaces' }] };
  try {
    const markup = await prerenderAll(
      await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: product2.slug }) })
    );
    expect(markup).not.toContain('compare-row-registered-features');
    expect(rowHeaders(markup)).toContain('둘 다 있는 기능 · Share');
    expect(markup).toMatch(/data-testid="compare-row-shared-feature-a1-2"[^>]*>Share spaces</);
  } finally {
    featureComparison.current = [];
    delete columns[product1.slug];
    delete columns[product2.slug];
  }
});

it.each([
  ['ko', 'first', 1, '그 밖에 등록된 기능 없음', '등록된 기능 없음'],
  ['ko', 'second', 2, '그 밖에 등록된 기능 없음', '등록된 기능 없음'],
  ['en', 'first', 1, 'No other features listed', 'No features listed'],
  ['en', 'second', 2, 'No other features listed', 'No features listed'],
] as const)(
  'tells the %s reader whether the %s service lists nothing more or nothing at all',
  async (locale, _side, column, nothingMore, nothingAtAll) => {
    const [listed, other] = column === 1 ? [product1, product2] : [product2, product1];
    const comparison = column === 1 ? featureComparison : secondFeatureComparison;
    const history = { id: 'f1', name: 'Release calendar', summary: null };
    const criterion = { criterionId: 'history', label: 'History', definition: 'Earlier versions' };
    const readEmptyCell = async () => {
      const markup = await prerenderAll(
        await ComparePage({ params: Promise.resolve({ locale, slug1: product1.slug, slug2: product2.slug }) })
      );
      return {
        text: new RegExp(`data-testid="compare-row-registered-features-${column}"[^>]*><span[^>]*>([^<]+)`).exec(
          markup
        )?.[1],
        calendarCount: markup.match(/Release calendar/g)?.length ?? 0,
      };
    };
    columns[other.slug] = { links: [], features: [{ id: 'f3', name: 'Board', summary: null }] };
    try {
      columns[listed.slug] = { links: [], features: [history] };
      comparison.current = [{ ...criterion, features: [history] }];
      expect(await readEmptyCell()).toEqual({ text: nothingMore, calendarCount: 1 });

      columns[listed.slug] = { links: [], features: [] };
      comparison.current = [];
      expect(await readEmptyCell()).toEqual({ text: nothingAtAll, calendarCount: 0 });
    } finally {
      comparison.current = [];
      delete columns[product1.slug];
      delete columns[product2.slug];
    }
  }
);

it('reads a feature both services describe in the same words once instead of twice', async () => {
  columns[product1.slug] = {
    links: [],
    features: [
      { id: 'a1', name: 'Share', summary: 'Share pages with the team' },
      { id: 'a2', name: 'Database', summary: 'Tables and boards' },
    ],
  };
  columns[product2.slug] = {
    links: [],
    features: [
      { id: 'b1', name: 'share', summary: 'Share spaces' },
      { id: 'b2', name: 'Database', summary: ' Tables and boards ' },
    ],
  };
  try {
    const markup = await prerenderAll(
      await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: product2.slug }) })
    );

    expect(rowHeaders(markup).slice(0, 2)).toEqual(['둘 다 있는 기능 · Share', '그 밖에 둘 다 있는 기능']);
    expect(markup).not.toContain('compare-row-shared-feature-a2');
    expect(markup).toMatch(/data-testid="compare-row-same-features"[^>]*>.*Database.*Tables and boards/);
    expect(markup.match(/Tables and boards/g)).toHaveLength(1);
  } finally {
    delete columns[product1.slug];
    delete columns[product2.slug];
  }
});

it('pairs the same features in English as in Korean when only one service is translated', async () => {
  originals[product1.slug] = [
    { id: 'a1', name: '검색', summary: '이름으로 찾기' },
    { id: 'a2', name: '결제', summary: '카드로 결제' },
    { id: 'a3', name: '알림', summary: null },
  ];
  originals[product2.slug] = [
    { id: 'b1', name: '알림', summary: null },
    { id: 'b2', name: '검 색', summary: '상품 찾기' },
  ];
  const pairedRows = async (locale: string) => {
    const markup = await prerenderAll(
      await ComparePage({ params: Promise.resolve({ locale, slug1: product1.slug, slug2: product2.slug }) })
    );
    return rowHeaders(markup).filter(name => /^(둘 다 있는 기능|In both) · /.test(name));
  };
  try {
    originalReads.length = 0;
    columns[product1.slug] = { links: [], features: originals[product1.slug] as Column['features'] };
    columns[product2.slug] = { links: [], features: originals[product2.slug] as Column['features'] };
    expect(await pairedRows('ko')).toEqual(['둘 다 있는 기능 · 검색', '둘 다 있는 기능 · 알림']);
    expect(originalReads).toEqual([]);

    columns[product1.slug] = {
      links: [],
      features: [
        { id: 'a1', name: 'Search', summary: 'Find by name' },
        { id: 'a2', name: 'Payments', summary: 'Pay by card' },
        { id: 'a3', name: '알림', summary: null },
      ],
    };
    columns[product2.slug] = {
      links: [],
      features: [
        { id: 'b1', name: 'Notifications', summary: null },
        { id: 'b2', name: '검 색', summary: '상품 찾기' },
      ],
    };
    expect(await pairedRows('en')).toEqual(['In both · Search', 'In both · Notifications']);
    expect(originalReads.sort()).toEqual(['studio/ko', 'workshop/ko']);

    originals[product2.slug] = new Error('original names timed out');
    expect(await pairedRows('en')).toEqual([]);
  } finally {
    for (const slug of [product1.slug, product2.slug]) {
      delete originals[slug];
      delete columns[slug];
    }
  }
});

it('reads differently named features with the same description as one feature and shows both names', async () => {
  const assets = '보유한 모든 자산을 확인할 수 있습니다.';
  columns[product1.slug] = {
    links: [],
    features: [
      { id: 'a1', name: '자산 관리', summary: assets },
      { id: 'a2', name: '송금', summary: '연락처로 보내기' },
      { id: 'a3', name: '인증', summary: ' ' },
      { id: 'a4', name: '내역', summary: null },
      { id: 'a5', name: '자산 요약', summary: assets },
    ],
  };
  columns[product2.slug] = {
    links: [],
    features: [
      { id: 'b1', name: '자산 조회', summary: `${assets} ` },
      { id: 'b2', name: '로그인', summary: ' ' },
      { id: 'b3', name: '알림', summary: null },
      { id: 'b4', name: '송금', summary: assets },
    ],
  };
  try {
    const markup = await prerenderAll(
      await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: product2.slug }) })
    );

    // 송금 pairs by name first, so its description is not used up by 자산 요약.
    expect(rowHeaders(markup).slice(0, 3)).toEqual([
      '한쪽에만 등록된 기능',
      '둘 다 있는 기능 · 송금',
      '그 밖에 둘 다 있는 기능',
    ]);
    expect(markup).toMatch(/data-testid="compare-row-same-features"[^>]*>.*자산 관리 \/ 자산 조회/);
    const oneSided = markup.slice(
      markup.indexOf('compare-row-registered-features-1'),
      markup.indexOf('compare-field-shared-feature-a2')
    );
    const names = [...oneSided.matchAll(/<strong[^>]*>([^<]+)</g)].map(([, name]) => name);
    expect(names).toEqual(['인증', '내역', '자산 요약', '로그인', '알림']);
  } finally {
    delete columns[product1.slug];
    delete columns[product2.slug];
  }
});

it('pairs by the registered description when only one service is translated', async () => {
  const summary = '보유한 모든 자산을 확인할 수 있습니다.';
  originals[product1.slug] = [{ id: 'a1', name: '자산 관리', summary }];
  originals[product2.slug] = [{ id: 'b1', name: '자산 조회', summary }];
  columns[product1.slug] = {
    links: [],
    features: [{ id: 'a1', name: 'Asset management', summary: 'See every asset you hold.' }],
  };
  columns[product2.slug] = { links: [], features: [{ id: 'b1', name: '자산 조회', summary }] };
  try {
    const markup = await prerenderAll(
      await ComparePage({ params: Promise.resolve({ locale: 'en', slug1: product1.slug, slug2: product2.slug }) })
    );

    expect(rowHeaders(markup)[0]).toBe('In both · Asset management / 자산 조회');
    expect(markup).not.toContain('compare-row-registered-features');
  } finally {
    for (const slug of [product1.slug, product2.slug]) {
      delete originals[slug];
      delete columns[slug];
    }
  }
});

it('records the comparison as the source of a product opened from it', async () => {
  const markup = await prerenderAll(
    await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: product2.slug }) })
  );
  for (const { slug } of [product1, product2]) expect(markup).toContain(`href="/ko/products/${slug}?from=compare"`);
});

it('starts with who each service suits and marks a side it could not read as unconfirmed', async () => {
  columns[product1.slug] = {
    description:
      '<p>Intro</p><h2>추천한다면 -<br>한곳에서</h2><ul><li>Plans in one place<ul><li>Nested</li></ul></li></ul><h2>아쉽다면 -</h2><ul><li>Takes time to learn</li></ul><p>Outro</p>',
    links: [],
    features: [{ id: 'f1', name: 'Release calendar', summary: null }],
  };
  try {
    const markup = await prerenderAll(
      await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: product2.slug }) })
    );

    expect(rowHeaders(markup).slice(0, 3)).toEqual(['어울리는 경우', '아쉬운 점', '기능']);
    expect(markup).toMatch(/data-testid="compare-row-recommend-1"[^>]*><ul[^>]*><li>Plans in one place<\/li><\/ul>/);
    expect(markup).toMatch(/data-testid="compare-row-regret-1"[^>]*><ul[^>]*><li>Takes time to learn<\/li><\/ul>/);
    expect(markup).toMatch(/data-testid="compare-row-recommend-2"[^>]*><span[^>]*>미확인</);
    expect(markup).not.toContain('Outro');
  } finally {
    delete columns[product1.slug];
  }
});

it('reads who a translated service suits under any English title and keeps it when the Korean text cannot be read', async () => {
  const introduction = (recommend: string, regret: string, points: [string, string]) =>
    `<h2>${recommend}</h2><ul><li>${points[0]}</li></ul><h2>${regret}</h2><ul><li>${points[1]}</li></ul>`;
  originalDescriptions[product1.slug] = introduction('추천한다면 - 빠른 결제', '아쉽다면 - 설정', ['빠름', '복잡함']);
  originalDescriptions[product2.slug] = introduction('추천한다면', '아쉽다면', ['쉬움', '느림']);
  columns[product1.slug] = {
    ...emptyColumn,
    description: introduction('Recommended if – Fast payment', 'Drawbacks – Settings', ['Fast', 'Complex']),
  };
  columns[product2.slug] = { ...emptyColumn, description: originalDescriptions[product2.slug] };
  const readPage = async () =>
    prerenderAll(
      await ComparePage({ params: Promise.resolve({ locale: 'en', slug1: product1.slug, slug2: product2.slug }) })
    );
  try {
    const markup = await readPage();
    expect(rowHeaders(markup).slice(0, 2)).toEqual(['Good fit if', 'Watch out for']);
    expect(markup).toMatch(/data-testid="compare-row-recommend-1"[^>]*><ul[^>]*><li>Fast<\/li>/);
    expect(markup).toMatch(/data-testid="compare-row-regret-1"[^>]*><ul[^>]*><li>Complex<\/li>/);
    expect(markup).toMatch(/data-testid="compare-row-recommend-2"[^>]*><ul[^>]*><li>쉬움<\/li>/);

    originals[product1.slug] = new Error('original text timed out');
    const withoutOriginal = await readPage();
    expect(withoutOriginal).toMatch(/data-testid="compare-row-recommend-1"[^>]*><span[^>]*>Unconfirmed</);
    expect(withoutOriginal).toMatch(/data-testid="compare-row-recommend-2"[^>]*><ul[^>]*><li>쉬움<\/li>/);
  } finally {
    delete originals[product1.slug];
    for (const slug of [product1.slug, product2.slug]) {
      delete originalDescriptions[slug];
      delete columns[slug];
    }
  }
});

it('names everything a failed service detail lookup left out and offers to load it again', async () => {
  columns[product1.slug] = new Error('detail lookup timed out');
  try {
    const markup = await prerenderAll(
      await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: product2.slug }) })
    );

    expect(markup).toMatch(
      /role="alert"[^>]*>공식 사이트, 어울리는 경우, 아쉬운 점, 등록된 기능을 불러오지 못했습니다\.<.*<button[^>]*>다시 시도<\/button>/
    );
  } finally {
    delete columns[product1.slug];
  }
});

it('keeps the official link and registered features when the switch candidates cannot be read', async () => {
  columns[product1.slug] = {
    links: [{ id: 'l1', link: 'https://studio.example', role: 'official' }],
    features: [{ id: 'f1', name: 'Release calendar', summary: null }],
  };
  alternatives[product1.slug] = new Error('candidate lookup timed out');
  try {
    const markup = await prerenderAll(
      await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: product2.slug }) })
    );

    expect(markup).toMatch(/<a[^>]*href="https:\/\/studio\.example"[^>]*>공식 사이트/);
    expect(markup).toMatch(/data-testid="compare-row-registered-features-1"[^>]*>.*Release calendar/);
    expect(markup.match(/다른 서비스로 바꾸기/g)).toBeNull();
    expect(markup).toMatch(/role="alert"[^>]*>다른 비교 상대를 불러오지 못했습니다\.</);
    expect(markup).not.toContain('아쉬운 점');
  } finally {
    delete columns[product1.slug];
    delete alternatives[product1.slug];
  }
});

it('shows an unread upvote count as unknown instead of zero', async () => {
  product1.voteCount = null;
  try {
    const markup = renderToStaticMarkup(
      await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: product2.slug }) })
    );

    expect(markup).toMatch(
      /data-testid="compare-row-vote-count-1"[^>]*><span role="img" aria-label="추천 수 알 수 없음"[^>]*>—<\/span>/
    );
    expect(markup).toMatch(/data-testid="compare-row-vote-count-2"[^>]*><span class="tabular-nums">7<\/span>/);
  } finally {
    product1.voteCount = 2;
  }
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
  };
  columns[product2.slug] = {
    links: [],
    features: [{ id: 'f3', name: 'Board', summary: null }],
  };
  product1.ownedCompany = null;
  product1.summary = 'A long overview '.repeat(8);
  try {
    const markup = await prerenderAll(
      await ComparePage({ params: Promise.resolve({ locale: 'ko', slug1: product1.slug, slug2: product2.slug }) })
    );

    expect(rowHeaders(markup)).toEqual(['버전 기록', '그 밖의 기능', '설명', '추천 수', '태그']);
    expect(markup).toMatch(/data-testid="compare-row-feature-history-2"[^>]*><span[^>]*>미확인<\/span>/);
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
