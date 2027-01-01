import { ApolloClient, InMemoryCache } from '@apollo/client';
import { SchemaLink } from '@apollo/client/link/schema';
import { NextIntlClientProvider } from 'next-intl';
import { createElement, type ComponentProps, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { UrlObject } from 'node:url';
import en from '../messages/en.json';
import ko from '../messages/ko.json';

const { getClient, captureException, cachedReads, cacheEntries } = vi.hoisted(() => ({
  getClient: vi.fn(),
  captureException: vi.fn(),
  cachedReads: new Map<string, { revalidate?: number | false }>(),
  cacheEntries: new Map<string, unknown>(),
}));
vi.mock('../app/getServerClient', () => ({ getClient }));
vi.mock('@sentry/nextjs', () => ({ captureException }));
// Mirrors Next's data cache: a resolved value is kept for its key and arguments, a rejected read is not stored.
vi.mock('next/cache', () => ({
  unstable_cache:
    <Args extends unknown[], Data>(
      read: (...args: Args) => Promise<Data>,
      keyParts: string[],
      options: { revalidate?: number | false }
    ) =>
    async (...args: Args) => {
      cachedReads.set(keyParts.join(','), options);
      const key = JSON.stringify([keyParts, args]);
      if (!cacheEntries.has(key)) cacheEntries.set(key, await read(...args));
      return cacheEntries.get(key) as Data;
    },
}));
vi.mock('@darun/ui-layout', () => ({ Layout: ({ children }: { children: ReactNode }) => children }));
vi.mock('../app/[locale]/feature-discovery/FeatureDiscoveryProducts', () => ({
  FeatureDiscoveryProducts: ({ initialPage }: { initialPage: { products: { features: { name: string }[] }[] } }) =>
    initialPage.products.flatMap(product => product.features.map(feature => feature.name)).join(', '),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('../i18n/navigation', async () => {
  const { formatUrl } = await import('next/dist/shared/lib/router/utils/format-url.js');
  return {
    Link: ({
      href,
      prefetch: _prefetch,
      ...props
    }: Omit<ComponentProps<'a'>, 'href'> & { href: string | UrlObject; prefetch?: boolean }) =>
      createElement('a', { ...props, href: typeof href === 'string' ? href : formatUrl(href) }),
  };
});
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async ({ locale, namespace }: { locale: 'ko' | 'en'; namespace: string }) =>
      createTranslator({ locale, messages: locale === 'ko' ? ko : en, namespace: namespace as never }),
  };
});

import ActionDiscoveryPage from '../app/[locale]/actions/page';
import FeatureDiscoveryPage from '../app/[locale]/feature-discovery/page';
import { HomeDiscoveryLinks, HomeHeroHeadline, HomeMagazineSection } from '../app/[locale]/HomeSections';

const { buildSchema } = createRequire(import.meta.url)('graphql') as typeof import('graphql');
const schema = buildSchema(readFileSync(new URL('../../graphql-api/schema.graphql', import.meta.url), 'utf8'));

function serve(rootValue: Record<string, unknown>) {
  // Work examples and the free export list are empty unless a test says otherwise.
  const value = { publicWorkExamples: [], productsWithFreeExport: { products: [], nextAfter: null }, ...rootValue };
  getClient.mockReturnValue(
    new ApolloClient({ cache: new InMemoryCache(), link: new SchemaLink({ schema, validate: true, rootValue: value }) })
  );
}

const criterion = [
  { id: 'history', labelKo: '버전 기록', labelEn: 'Version history', definitionKo: '이전 상태', definitionEn: 'Older' },
];
const freeExportProduct = [
  { id: '1', name: 'Paper', slug: 'paper', sourceUrl: 'https://example.com', checkedOn: '2026-12-01' },
];
const link = (id: string) => ({ id, productName: 'Paper', title: '', url: 'https://example.com/docs' });

function renderClient(node: ReactNode, locale: 'ko' | 'en' = 'ko') {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={locale === 'ko' ? ko : en} timeZone="Asia/Seoul">
      {node}
    </NextIntlClientProvider>
  );
}

afterEach(() => {
  getClient.mockReset();
  captureException.mockReset();
  cacheEntries.clear();
});

describe('home entry points', () => {
  it('leaves out each entry point whose destination has nothing to show', async () => {
    serve({
      publicFeatureCriteria: [],
      productActionLinks: ({ role }: { role: string }) => ({
        links: role === 'download' ? [link('download-1')] : [],
        nextAfter: null,
      }),
    });

    const html = renderToStaticMarkup(await HomeDiscoveryLinks({ locale: 'ko' }));

    expect(html).toContain('href="/actions?role=download"');
    expect(html).not.toContain('/feature-discovery');
    expect(html).not.toContain('role=documentation');
  });

  it.each([
    { criteria: 0, freeExports: 0, shown: false },
    { criteria: 0, freeExports: 1, shown: true },
    { criteria: 1, freeExports: 0, shown: true },
    { criteria: 1, freeExports: 1, shown: true },
  ])(
    'links to feature discovery ($shown) with $criteria public criteria and $freeExports free export services',
    async ({ criteria, freeExports, shown }) => {
      serve({
        publicFeatureCriteria: criterion.slice(0, criteria),
        productActionLinks: () => ({ links: [], nextAfter: null }),
        productsWithFreeExport: { products: freeExportProduct.slice(0, freeExports), nextAfter: null },
      });

      const html = renderToStaticMarkup(await HomeDiscoveryLinks({ locale: 'ko' }));

      expect(html.includes('href="/feature-discovery"')).toBe(shown);
      expect(captureException).not.toHaveBeenCalled();
    }
  );

  it('opens the free export list from the home link when no criterion is public', async () => {
    serve({
      publicFeatureCriteria: [],
      productActionLinks: () => ({ links: [], nextAfter: null }),
      productsWithFreeExport: { products: freeExportProduct, nextAfter: null },
    });

    expect(renderToStaticMarkup(await HomeDiscoveryLinks({ locale: 'ko' }))).toContain('href="/feature-discovery"');
    const destination = renderToStaticMarkup(
      await FeatureDiscoveryPage({ params: Promise.resolve({ locale: 'ko' }), searchParams: Promise.resolve({}) })
    );
    expect(destination).toMatch(/<h2[^>]*>무료 플랜에서 내보내기 가능<\/h2>/);
    expect(destination).toContain('href="/products/paper?from=feature-discovery"');
  });

  it('keeps the feature discovery link, and only that one, when just the free export list cannot be read', async () => {
    const empty = { publicFeatureCriteria: [], productActionLinks: () => ({ links: [], nextAfter: null }) };
    serve({
      ...empty,
      productsWithFreeExport: () => {
        throw new Error('free export unavailable');
      },
    });
    const html = renderToStaticMarkup(await HomeDiscoveryLinks({ locale: 'ko' }));
    expect(html).toContain('href="/feature-discovery"');
    expect(html).not.toContain('/actions');
    expect(html).not.toContain('/work-examples');
    expect(captureException).toHaveBeenCalledOnce();

    serve(empty);
    expect(renderToStaticMarkup(await HomeDiscoveryLinks({ locale: 'ko' }))).not.toContain('/feature-discovery');
  });

  it('links to work examples only while one is public', async () => {
    serve({
      publicFeatureCriteria: [],
      productActionLinks: () => ({ links: [], nextAfter: null }),
      publicWorkExamples: ({ kind }: { kind: string }) =>
        kind === 'ROADMAP'
          ? [
              {
                id: 'example-1',
                titleKo: '로드맵',
                titleEn: 'Roadmap',
                descriptionKo: null,
                descriptionEn: null,
                exampleUrl: 'https://example.com/roadmap',
                templateUrl: null,
                productSlug: 'paper',
                productName: 'Paper',
              },
            ]
          : [],
    });
    const html = renderToStaticMarkup(await HomeDiscoveryLinks({ locale: 'ko' }));
    expect(html).toContain('href="/work-examples"');
    expect(html).not.toContain('href="/feature-discovery"');
  });

  it('opens the contribution guides when only guides are public, since the page opens on roadmaps', async () => {
    serve({
      publicFeatureCriteria: [],
      productActionLinks: () => ({ links: [], nextAfter: null }),
      publicWorkExamples: ({ kind }: { kind: string }) =>
        kind === 'CONTRIBUTION_GUIDE'
          ? [
              {
                id: 'guide-1',
                titleKo: '기여 안내',
                titleEn: 'Contribution guide',
                descriptionKo: null,
                descriptionEn: null,
                exampleUrl: 'https://example.com/guide',
                templateUrl: null,
                productSlug: 'paper',
                productName: 'Paper',
              },
            ]
          : [],
    });
    const html = renderToStaticMarkup(await HomeDiscoveryLinks({ locale: 'ko' }));
    expect(html).toContain('href="/work-examples?type=contribution-guide"');
  });

  it('keeps every entry point when the counts come back without a field', async () => {
    getClient.mockReturnValue({
      query: async () => ({
        data: { publicFeatureCriteria: [], documentation: { links: [] }, download: { links: [] } },
      }),
    });

    const html = renderToStaticMarkup(await HomeDiscoveryLinks({ locale: 'ko' }));

    expect(html).toContain('href="/feature-discovery"');
    expect(html).toContain('href="/work-examples"');
    expect(html).toContain('href="/actions?role=documentation"');
    expect(captureException).toHaveBeenCalledOnce();
  });

  it('hides the whole row when every destination is empty', async () => {
    serve({ publicFeatureCriteria: [], productActionLinks: () => ({ links: [], nextAfter: null }) });

    expect(await HomeDiscoveryLinks({ locale: 'en' })).toBeNull();
  });

  it('keeps every entry point when the counts cannot be read', async () => {
    serve({
      publicFeatureCriteria: () => {
        throw new Error('criteria unavailable');
      },
      productActionLinks: () => ({ links: [], nextAfter: null }),
    });

    const html = renderToStaticMarkup(await HomeDiscoveryLinks({ locale: 'ko' }));

    expect(html).toContain('href="/feature-discovery"');
    expect(html).toContain('href="/actions?role=documentation"');
    expect(html).toContain('href="/actions?role=download"');
  });

  it('shows the magazine section only while an article is public', async () => {
    serve({ publishedMagazines: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } } });
    expect(renderClient(await HomeMagazineSection({ locale: 'ko' }))).toBe('');
    cacheEntries.clear();

    serve({
      publishedMagazines: {
        edges: [{ node: { id: '1', slug: 'notes.md', title: 'Field notes', summary: null, backgroundImageUrl: '' } }],
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    });
    const html = renderClient(await HomeMagazineSection({ locale: 'ko' }));

    expect(html).toContain('매거진');
    expect(html).toContain('href="/ko/magazines/notes%2Emd"');
    expect(html).toContain('href="/ko/magazines"');
  });

  it('hides the magazine section when the articles cannot be read', async () => {
    serve({
      publishedMagazines: () => {
        throw new Error('magazines unavailable');
      },
    });

    expect(await HomeMagazineSection({ locale: 'ko' })).toBeNull();
    expect(captureException).toHaveBeenCalledOnce();
  });
});

describe('home public reads', () => {
  it('ask the API once per ten minutes for each key instead of on every home request', async () => {
    serve({
      publicFeatureCriteria: [],
      productActionLinks: () => ({ links: [], nextAfter: null }),
      publishedMagazines: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } },
    });

    await HomeDiscoveryLinks({ locale: 'ko' });
    await HomeDiscoveryLinks({ locale: 'ko' });
    await HomeDiscoveryLinks({ locale: 'en' });
    await HomeMagazineSection({ locale: 'ko' });
    await HomeMagazineSection({ locale: 'en' });

    expect(Object.fromEntries(cachedReads)).toEqual({
      'home-discovery-destinations': { revalidate: 600 },
      'home-has-free-export': { revalidate: 600 },
      'home-published-magazines': { revalidate: 600 },
    });
    // One discovery read per locale, and one free export read and one magazine read shared by both locales.
    expect(getClient).toHaveBeenCalledTimes(4);
    expect(getClient).toHaveBeenCalledWith({ static: true });
  });

  it('reads the API on every request in the development server', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    cachedReads.clear();
    try {
      serve({ publicFeatureCriteria: [], productActionLinks: () => ({ links: [], nextAfter: null }) });
      expect(renderToStaticMarkup(await HomeDiscoveryLinks({ locale: 'en' }))).not.toContain('/feature-discovery');

      serve({ publicFeatureCriteria: [{ id: 'history' }], productActionLinks: () => ({ links: [], nextAfter: null }) });
      expect(renderToStaticMarkup(await HomeDiscoveryLinks({ locale: 'en' }))).toContain('/feature-discovery');
      expect(cachedReads.size).toBe(0);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('does not keep a failed count, so the next home request reads it again', async () => {
    serve({
      publicFeatureCriteria: () => {
        throw new Error('criteria unavailable');
      },
      productActionLinks: () => ({ links: [], nextAfter: null }),
    });
    const fallback = renderToStaticMarkup(await HomeDiscoveryLinks({ locale: 'ko' }));
    expect(fallback).toContain('href="/feature-discovery"');
    expect(captureException).toHaveBeenCalledOnce();

    serve({ publicFeatureCriteria: [], productActionLinks: () => ({ links: [], nextAfter: null }) });

    expect(renderToStaticMarkup(await HomeDiscoveryLinks({ locale: 'ko' }))).not.toContain('/feature-discovery');
  });
});

describe('home service count', () => {
  it('reads the headline count at most once per ten minutes for every locale', async () => {
    serve({ productsCount: 42 });

    expect(await HomeHeroHeadline({ locale: 'ko', fallback: 'fallback' })).toBe(
      '서비스 42개의 기능과 대안을 비교합니다'
    );
    expect(await HomeHeroHeadline({ locale: 'en', fallback: 'fallback' })).toBe(
      'Compare features and alternatives for 42 services'
    );
    expect(cachedReads.get('home-products-count')).toEqual({ revalidate: 600 });
    expect(getClient).toHaveBeenCalledTimes(1);
  });

  it('shows a zero count as a number', async () => {
    serve({ productsCount: 0 });

    expect(await HomeHeroHeadline({ locale: 'en', fallback: 'fallback' })).toBe(
      'Compare features and alternatives for 0 services'
    );
  });

  it('keeps the count-free headline after a failed read and asks again on the next request', async () => {
    serve({
      productsCount: () => {
        throw new Error('count unavailable');
      },
    });

    expect(await HomeHeroHeadline({ locale: 'ko', fallback: 'fallback' })).toBe('fallback');
    expect(captureException).toHaveBeenCalledOnce();

    serve({ productsCount: 7 });

    expect(await HomeHeroHeadline({ locale: 'ko', fallback: 'fallback' })).toBe(
      '서비스 7개의 기능과 대안을 비교합니다'
    );
  });
});

describe('empty destinations offer a next step', () => {
  it('shows the free export list and links to the ranking when no feature criterion is public', async () => {
    serve({ publicFeatureCriteria: [], productsWithFreeExport: { products: [], nextAfter: null } });

    const html = renderToStaticMarkup(
      await FeatureDiscoveryPage({
        params: Promise.resolve({ locale: 'ko' }),
        searchParams: Promise.resolve({}),
      })
    );

    expect(html).toContain('이 기능이 확인된 서비스가 없습니다.');
    expect(html).not.toContain('등록된 기능 기준이 없습니다.');
    expect(html).toMatch(/<a[^>]*href="\/ranking"[^>]*>인기 랭킹 보기<\/a>/);
  });

  it('links to the ranking when a link type has no entries', async () => {
    serve({ productActionLinks: () => ({ links: [], nextAfter: null }) });

    const html = renderToStaticMarkup(
      await ActionDiscoveryPage({
        params: Promise.resolve({ locale: 'en' }),
        searchParams: Promise.resolve({ role: 'download' }),
      })
    );

    expect(html).toContain('No links of this type are listed.');
    expect(html).toMatch(/<a[^>]*href="\/ranking"[^>]*>View popular ranking<\/a>/);
  });
});

describe('product links', () => {
  const open = async (locale: string, role: string, title: string) => {
    serve({
      productActionLinks: () => ({
        links: [{ id: 'link', productName: 'Melon', title, url: 'https://example.com/start' }],
        nextAfter: null,
      }),
    });
    return renderToStaticMarkup(
      await ActionDiscoveryPage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve({ role }) })
    );
  };

  it.each([
    ['en', 'documentation', '문서', 'Read official docs · Documentation'],
    ['en', 'download', '앱스토어', 'Download · App Store'],
    ['en', 'download', 'Mac (Apple Silicon)', 'Download · Mac (Apple Silicon)'],
    ['en', 'download', ' ', 'Download'],
    ['ko', 'documentation', '문서', '공식 문서 읽기 · 문서'],
    ['ko', 'download', '앱스토어', '다운로드 · 앱스토어'],
  ])('names a %s %s link titled "%s" in the language of the page', async (locale, role, title, label) => {
    expect(await open(locale, role, title)).toContain(`>${label}</span>`);
  });
});

describe('feature discovery chips', () => {
  const criteria = [
    {
      id: 'history',
      labelKo: '버전 기록',
      labelEn: 'Version history',
      definitionKo: '이전 상태 확인',
      definitionEn: 'Older states',
    },
    {
      id: 'export',
      labelKo: '내보내기',
      labelEn: 'Export',
      definitionKo: '파일로 내보내기',
      definitionEn: 'Export files',
    },
  ];

  it('lays every criterion and the free export condition out as chips without a separate submit step', async () => {
    serve({ publicFeatureCriteria: criteria });

    const html = renderToStaticMarkup(
      await FeatureDiscoveryPage({ params: Promise.resolve({ locale: 'ko' }), searchParams: Promise.resolve({}) })
    );
    const chips = [
      ...html.matchAll(
        /<a[^>]*href="(\/ko\/feature-discovery\?[^"]+)"[^>]*>(?:<svg.*?<\/svg>)?<span[^>]*>([^<]+)<\/span>/g
      ),
    ].map(([, href, label]) => [href, label]);

    expect(chips).toEqual([
      ['/ko/feature-discovery?usage=free-export', '무료 플랜에서 내보내기 가능'],
      ['/ko/feature-discovery?criterion=export', '내보내기'],
      ['/ko/feature-discovery?criterion=history', '버전 기록'],
    ]);
    expect(html).not.toContain('<select');
    expect(html).not.toContain('<form');
    expect(html.match(/<nav aria-label="기능 기준">.*?<\/nav>/)?.[0]).not.toContain('aria-current');
  });

  it('shows the services of a chosen chip on the page the chip opens', async () => {
    serve({
      publicFeatureCriteria: criteria,
      productsByFeatureCriterion: {
        products: [
          { id: 'p', name: 'Paper', slug: 'paper', features: [{ id: 'f', name: 'Named versions', summary: null }] },
        ],
        nextAfter: null,
      },
    });

    const html = renderToStaticMarkup(
      await FeatureDiscoveryPage({
        params: Promise.resolve({ locale: 'ko' }),
        searchParams: Promise.resolve({ criterion: 'history' }),
      })
    );

    expect(html).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/ko\/feature-discovery\?criterion=history"/);
    expect(html).toMatch(/<h2 id="selected-criterion"[^>]*>버전 기록<\/h2>/);
    expect(html).toContain('Named versions');
  });
});

describe('free plan export view', () => {
  const renderFreeExport = async (locale: 'ko' | 'en' = 'ko', after?: string) =>
    renderToStaticMarkup(
      await FeatureDiscoveryPage({
        params: Promise.resolve({ locale }),
        searchParams: Promise.resolve({ usage: 'free-export', after }),
      })
    );

  it('shows the export list as the chosen chip under the feature discovery heading', async () => {
    serve({
      publicFeatureCriteria: [],
      productsWithFreeExport: {
        products: [
          { id: '1', name: 'Paper', slug: 'paper', sourceUrl: 'https://example.com', checkedOn: '2026-12-01' },
        ],
        nextAfter: '1',
      },
    });

    const html = await renderFreeExport();

    expect(html).toMatch(/<h1[^>]*>기능으로 서비스 찾기<\/h1>/);
    expect(html).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/ko\/feature-discovery\?usage=free-export"/);
    expect(html).toMatch(/<h2[^>]*>무료 플랜에서 내보내기 가능<\/h2>/);
    expect(html).not.toContain('usage=all');
    expect(html).toMatch(/<a[^>]*href="\?usage=free-export&amp;after=1"[^>]*>다음 페이지<\/a>/);
  });

  it('names the export list in the error and keeps a retry', async () => {
    serve({
      productsWithFreeExport: () => {
        throw new Error('unavailable');
      },
    });

    const html = await renderFreeExport();

    expect(html).toContain('내보내기 지원 목록을 불러오지 못했습니다.');
    expect(html).toMatch(/<button[^>]*>다시 시도<\/button>/);
  });

  it.each([
    ['ko', '다른 기능 기준을 불러오지 못했습니다.', '다시 시도', '버전 기록', '출처 보기'],
    ['en', 'Could not load the other feature criteria.', 'Try again', 'Version history', 'View source'],
  ] as const)(
    'keeps the %s export list and offers to read the missing criteria again',
    async (locale, failed, retry, label, source) => {
      const pagesRead: (string | null | undefined)[] = [];
      const productsWithFreeExport = ({ after }: { after?: string | null }) => {
        pagesRead.push(after);
        return { products: freeExportProduct, nextAfter: null };
      };
      serve({
        productsWithFreeExport,
        publicFeatureCriteria: () => {
          throw new Error('criteria unavailable');
        },
      });
      const html = await renderFreeExport(locale, '1');

      expect(html).toContain(failed);
      expect(html.match(new RegExp(`<button[^>]*>${retry}</button>`, 'g'))).toHaveLength(1);
      expect(html).toContain('href="/products/paper?from=feature-discovery"');
      expect(html).toMatch(new RegExp(`<a[^>]*href="https://example.com"[^>]*>${source}</a>`));

      serve({ productsWithFreeExport, publicFeatureCriteria: criterion });
      const recovered = await renderFreeExport(locale, '1');

      expect(recovered).not.toContain(failed);
      expect(recovered).toContain(label);
      expect(recovered).toMatch(/<a[^>]*aria-current="page"[^>]*usage=free-export"/);
      expect(pagesRead).toEqual(['1', '1']);
    }
  );

  it('does not treat a directory without criteria as a failure', async () => {
    serve({ publicFeatureCriteria: [], productsWithFreeExport: { products: freeExportProduct, nextAfter: null } });

    expect(await renderFreeExport()).not.toContain('role="alert"');
  });
});
