import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/client';
import { SchemaLink } from '@apollo/client/link/schema';
import { productMentionHref } from '@darun/magazines-shell/mentions';
import { SUBMIT_FORM_URL } from '@darun/ui-layout';
import MarkdownIt from 'markdown-it';
import { createTranslator } from 'next-intl';
import { getRouteMatcher } from 'next/dist/shared/lib/router/utils/route-matcher';
import { getRouteRegex } from 'next/dist/shared/lib/router/utils/route-regex';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest, NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { intlMiddleware } = vi.hoisted(() => ({ intlMiddleware: vi.fn() }));
vi.mock('../app/getServerClient', async importOriginal => {
  const { getClient } = await importOriginal<typeof import('../app/getServerClient')>();
  return { getClient: vi.fn(getClient) };
});
vi.mock('next-client-cookies/server', () => ({
  getCookies: () => {
    throw new Error('Public Markdown requests must not read cookies');
  },
}));
vi.mock('next-intl/middleware', () => ({ default: () => intlMiddleware }));
import { GET, HEAD } from '../app/api/markdown/[...path]/route';
import { getClient as serverGetClient } from '../app/getServerClient';
import en from '../messages/en.json';
import ko from '../messages/ko.json';
import middleware, { config } from '../middleware';
import { contentHtml, contentMarkdown, mergedTableHtml, tableHtml } from './markdown-content.fixture';

const { buildSchema } = createRequire(import.meta.url)('graphql') as typeof import('graphql');
const schema = buildSchema(readFileSync(new URL('../../graphql-api/schema.graphql', import.meta.url), 'utf8'));
const matchMarkdownRoute = getRouteMatcher(getRouteRegex('/api/markdown/[...path]'));
const getClient = vi.mocked(serverGetClient);
const realGetClient = getClient.getMockImplementation();
vi.mock('next-intl/server', () => ({
  getTranslations: async ({
    locale,
    namespace,
  }: {
    locale: string;
    namespace: 'About' | 'Compare' | 'Magazine.info' | 'Magazine.index' | 'Ranking.recent' | 'DiscontinuationNotice';
  }) => {
    if (
      namespace === 'About' ||
      namespace === 'Compare' ||
      namespace === 'Ranking.recent' ||
      namespace === 'DiscontinuationNotice'
    ) {
      return createTranslator({ locale, messages: locale === 'en' ? en : ko, namespace });
    }
    const messages = (locale === 'en' ? en : ko).Magazine;
    const copy = namespace === 'Magazine.info' ? messages.info : messages.index;
    return (key: keyof typeof copy) => copy[key];
  },
}));
const officialNoticeUrl = 'https://example.com/closure(review)?edition=classic&copy;=literal&#35;=number&lang=en';
const magazineSlugs = [
  ['design', 'design'],
  ['v1.2', 'v1.2'],
  ['한글', '%ED%95%9C%EA%B8%80'],
  ['c%2B%2B', 'c%252B%252B'],
  ['design#tools', 'design%23tools'],
  ['design?tools', 'design%3Ftools'],
  ['design/tools', 'design%2Ftools'],
  ['review.md', 'review%2Emd'],
] as const;

const llmsText = readFileSync(new URL('../public/llms.txt', import.meta.url), 'utf8');
const unregisteredFreeText = 'Free text';
const unregisteredLongSlug = 'a'.repeat(65);
const publicCategories = Array.from({ length: 17 }, (_, index) => ({
  id: `category-${index}`,
  slug: `category-${index}`,
  labelKo: `분류 ${index}`,
  labelEn: `Category ${index}`,
}));

let failRelations = false;
let companyName = 'Alpha Labs';
const fieldReads: string[] = [];
function readField<T>(slug: string, field: string, value: T): T {
  fieldReads.push(`${slug}.${field}`);
  if (failRelations) throw new Error(`fixture ${field} failure`);
  return value;
}

const product = (slug: string) => ({
  id: slug,
  slug,
  name: slug === 'alpha' ? 'Alpha 도구' : 'Beta 도구',
  summary: `${slug} 공개 요약`,
  description: `<p>${slug} 공개 본문</p>${contentHtml}${tableHtml.replace('A | B', `${slug} A | B`)}${mergedTableHtml.replace('>개인<', `>${slug} 개인<`)}`,
  updatedAt: '2026-10-01T00:00:00.000Z',
  publishedAt: '2026-09-01T00:00:00.000Z',
  tags: () => readField(slug, 'tags', [{ id: 'tag', name: '태그' }]),
  features: () =>
    readField(slug, 'features', [{ id: `${slug}-feature`, name: '기능', emoji: '📋', summary: '기능 요약' }]),
  ownedCompany: () => readField(slug, 'ownedCompany', slug === 'alpha' ? { name: companyName } : null),
  links: () =>
    readField(slug, 'links', [
      {
        id: `${slug}-official`,
        title: '공식 사이트',
        link:
          slug === 'external-links'
            ? 'https://alpha.example/start)more?edition=%28pro%29&lang=ko'
            : 'https://alpha.example/start',
        role: 'official',
      },
      { id: `${slug}-help`, title: '', link: 'https://alpha.example/help', role: 'documentation' },
    ]),
  alternativeDetails: () => {
    fieldReads.push(`${slug}.alternativeDetails`);
    return slug === 'empty'
      ? []
      : [
          {
            product: { id: 'beta', slug: 'beta', name: 'Beta 도구', summary: '대안 요약' },
            reason: '<example> 팀에 적합',
            difference: null,
          },
        ];
  },
});

function request(path: string[], sibling = false, method: 'GET' | 'HEAD' = 'GET') {
  return [
    new NextRequest(`http://localhost/api/markdown/${path.join('/')}`, {
      method,
      headers: sibling ? { 'x-darun-sibling-md': '1' } : {},
    }),
    { params: Promise.resolve({ path }) },
  ] as const;
}

function useGraphQLTransport(fetch: typeof globalThis.fetch) {
  if (!realGetClient) throw new Error('Missing the production GraphQL client fixture');
  vi.stubEnv('GRAPHQL_INTERNAL_URL', 'https://fixture.invalid/graphql');
  vi.stubGlobal('fetch', fetch);
  getClient.mockImplementation(realGetClient);
}

function magazineRequest(locale: string, segment: string | null, method: 'GET' | 'HEAD', sibling: boolean) {
  const detail = segment === null ? '' : `/${segment}`;
  const request = new NextRequest(`http://localhost/${locale}/magazines${detail}${sibling ? '.md' : ''}`, {
    method,
    headers: { Accept: sibling ? '*/*' : 'text/markdown' },
  });
  if (!unstable_doesMiddlewareMatch({ config, url: request.url })) {
    throw new Error(`No middleware match for ${request.url}`);
  }
  const rewrite = middleware(request);
  const pathname = new URL(rewrite.headers.get('x-middleware-rewrite')!).pathname;
  const params = matchMarkdownRoute(pathname);
  if (!params || !Array.isArray(params.path)) throw new Error(`No Markdown route for ${pathname}`);
  if (rewrite.headers.get('x-middleware-request-x-darun-sibling-md') === '1') {
    request.headers.set('x-darun-sibling-md', '1');
  }
  return {
    request,
    context: { params: Promise.resolve({ path: params.path }) },
  };
}

it('매거진 HTML은 locale 응답을 유지하며 저장 slug의 퍼센트 인코딩을 보존한다', () => {
  const request = new NextRequest('http://localhost/en/magazines/c%252B%252B?source=magazine');
  const intlResponse = NextResponse.rewrite('http://localhost/en/magazines/c%2B%2B?source=magazine', {
    request: { headers: new Headers({ 'x-next-intl-locale': 'en' }) },
  });
  intlResponse.cookies.set('NEXT_LOCALE', 'en');
  intlMiddleware.mockReturnValueOnce(intlResponse);

  const response = middleware(request);
  expect(response.headers.get('x-middleware-rewrite')).toBeNull();
  expect(response.headers.get('x-middleware-next')).toBe('1');
  expect(response.headers.get('x-middleware-request-x-next-intl-locale')).toBe('en');
  expect(response.cookies.get('NEXT_LOCALE')?.value).toBe('en');
  expect(response.headers.get('Vary')).toBe('Accept');
});

describe('상품 문서 미들웨어', () => {
  it.each([
    ['GET', '/ko/products/linear.app', '/api/markdown/ko/products/linear.app', 'text/markdown'],
    ['HEAD', '/en/products/linear.app', '/api/markdown/en/products/linear.app', 'text/markdown'],
    [
      'GET',
      '/en/products/linear.app/alternatives',
      '/api/markdown/en/products/linear.app/alternatives',
      'text/markdown',
    ],
    ['GET', '/en/products/linear.app.md', '/api/markdown/en/products/linear.app', 'text/html'],
    ['GET', '/ko/products/alpha', '/api/markdown/ko/products/alpha', 'text/markdown'],
  ])('%s %s에서 상품 Markdown을 선택한다', (method, path, destination, accept) => {
    const request = new NextRequest(`http://localhost${path}?source=product`, { method, headers: { Accept: accept } });

    expect(unstable_doesMiddlewareMatch({ config, url: request.url })).toBe(true);
    const response = middleware(request);
    expect(response.headers.get('x-middleware-rewrite')).toBe(`http://localhost${destination}?source=product`);
    if (path.endsWith('.md')) {
      expect(response.headers.get('x-middleware-request-x-darun-sibling-md')).toBe('1');
    } else {
      expect(response.headers.get('Vary')).toBe('Accept');
    }
  });

  it.each(['/products/linear.app', '/products/linear.app/alternatives'])(
    '%s에 언어 접두사를 붙이고 원래 주소와 쿼리를 보존한다',
    path => {
      const request = new NextRequest(`http://localhost${path}?source=product`, {
        headers: { Accept: 'text/html' },
      });

      expect(unstable_doesMiddlewareMatch({ config, url: request.url })).toBe(true);
      const response = middleware(request);
      expect(response.status).toBe(301);
      expect(response.headers.get('Location')).toBe(`http://localhost/ko${path}?source=product`);
    }
  );

  it.each([
    '/favicon.ico',
    '/images/default-product-icon.svg',
    '/fonts/example.woff2',
    '/api/markdown/ko/products/linear.app',
    '/_next/static/chunks/example.js',
    '/ko/products/linear.app/image.png',
  ])('%s에는 문서 미들웨어를 적용하지 않는다', url => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
  });
});

describe('공개 Markdown route의 실행 스키마 계약', () => {
  let magazineListState: 'ready' | 'empty' | 'error' | 'many' | 'middle-error';
  type CategoryPage = { slugs: string[]; next: string | null };
  let categoryPages: Record<string, CategoryPage>;
  let categoryReads: string[];
  let rankingState: 'ready' | 'empty' | 'error';
  beforeEach(() => {
    magazineListState = 'ready';
    rankingState = 'ready';
    categoryPages = { first: { slugs: ['alpha'], next: null } };
    categoryReads = [];
    failRelations = false;
    companyName = 'Alpha Labs';
    fieldReads.length = 0;
    vi.spyOn(console, 'error').mockImplementation(() => {});

    getClient.mockReturnValue(
      new ApolloClient({
        cache: new InMemoryCache(),
        link: new SchemaLink({
          schema,
          validate: true,
          rootValue: {
            publicProductCategories: publicCategories,
            categories: ({ first }: { first: number }) =>
              [{ ...publicCategories[0], id: 'unused', slug: 'unused' }, ...publicCategories].slice(0, first),
            categoryBySlug: ({ slug }: { slug: string }) => publicCategories.find(category => category.slug === slug),
            productsByCategory: ({ after }: { after?: string }) => {
              const cursor = after ?? 'first';
              categoryReads.push(cursor);
              const { slugs, next } = categoryPages[cursor];
              return {
                edges: slugs.map(slug => ({ node: product(slug) })),
                pageInfo: { hasNextPage: next !== null, endCursor: next },
              };
            },
            rankedProducts: () => [{ ...product('alpha'), voteCount: 3 }],
            recentlyVotedProducts: () => {
              if (rankingState === 'error') throw new Error('fixture ranking query failure');
              return {
                startsAt: '2026-11-01T08:30:00.000Z',
                endsAt: '2026-11-08T08:30:00.000Z',
                entries:
                  rankingState === 'empty' ? [] : [{ voteCount: 3, product: { ...product('alpha'), logoUrl: '' } }],
              };
            },
            productBySlug: ({ slug }: { slug: string }) => {
              if (slug === 'outage') throw new Error('fixture query failure');
              return slug === unregisteredFreeText ||
                slug === unregisteredLongSlug ||
                ['한글', 'missing', 'closed', 'closed-no-successor', 'withdrawn', 'paused', 'unpublished'].includes(
                  slug
                )
                ? null
                : product(slug === 'former-alpha' ? 'alpha' : slug);
            },
            productDiscontinuationNotice: ({ slug }: { slug: string }) =>
              slug === 'closed' || slug === 'closed-no-successor'
                ? {
                    name: 'Approved [Classic]',
                    endedOn: '2026-11-30',
                    officialUrl: officialNoticeUrl,
                    successor: slug === 'closed' ? { slug: 'replacement', name: 'Replacement' } : null,
                    alternatives: [{ slug: 'other', name: 'Other tool' }],
                  }
                : null,
            magazineBySlug: ({ slug }: { slug: string }) => {
              if (slug === 'outage') throw new Error('fixture magazine query failure');
              if (!magazineSlugs.some(([storedSlug]) => storedSlug === slug)) return null;
              return {
                id: slug,
                slug,
                title: '공개 매거진',
                content: `<p>본문: ${slug}</p><p><a href="${productMentionHref(slug, 'b')}">예전 이름</a>과 <a href="${productMentionHref(slug, 'gone')}">삭제된 서비스</a></p>${contentHtml}${tableHtml}${mergedTableHtml}`,
                featuredProducts:
                  slug === 'design'
                    ? [
                        { id: 'b', name: 'Beta [updated] <Plan>\u00a0&copy;', slug: 'current beta' },
                        { id: 'a', name: 'Alpha', slug: 'current-alpha' },
                      ]
                    : [],
              };
            },
            publishedMagazines: ({ first, after }: { first: number; after?: string }) => {
              if (magazineListState === 'many' || magazineListState === 'middle-error') {
                const start = Number(after ?? 0);
                if (start === 100 && magazineListState === 'middle-error')
                  throw new Error('middle magazine page failed');
                return {
                  edges: Array.from({ length: Math.min(first, 257 - start) }, (_, i) => ({
                    node: {
                      slug: `article-${start + i}`,
                      title: `Article ${start + i}`,
                      summary: null,
                    },
                  })),
                  pageInfo: {
                    hasNextPage: start + first < 257,
                    endCursor: String(start + first),
                  },
                };
              }
              if (magazineListState === 'error') throw new Error('fixture list query failure');
              if (magazineListState === 'empty')
                return {
                  edges: [],
                  pageInfo: { hasNextPage: false, endCursor: null },
                };
              return {
                edges: [
                  {
                    node: {
                      slug: 'review.md',
                      title: 'Review [notes]',
                      summary: '<img src="https://example.org/pixel.png">가 포함된 요약',
                    },
                  },
                ],
                pageInfo: { hasNextPage: false, endCursor: null },
              };
            },
          },
        }),
      })
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    getClient.mockReset();
  });

  it('최근 추천 순위의 Markdown 형식에서 집계 기간과 기간 내 추천 수를 제공한다', async () => {
    const publicUrl = 'http://localhost/en/ranking/recent.md';
    const rewrite = middleware(new NextRequest(publicUrl));
    expect(rewrite.headers.get('x-middleware-rewrite')).toBe('http://localhost/api/markdown/en/ranking/recent');
    expect(rewrite.headers.get('x-middleware-request-x-darun-sibling-md')).toBe('1');
    const response = await GET(...request(['en', 'ranking', 'recent'], true));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/markdown');
    expect(response.headers.get('link')).toBe('<https://www.darun.io/en/ranking/recent>; rel="canonical"');
    const body = await response.text();
    expect(body).toContain('2026-11-01T08:30:00.000Z – 2026-11-08T08:30:00.000Z');
    expect(body).toContain('[Alpha 도구](https://www.darun.io/en/products/alpha) — 3 upvotes');
  });

  it.each([
    ['empty', 200, '이 기간에 추천을 받은 공개 서비스가 없습니다.'],
    ['error', 500, '일시적인 오류가 발생했습니다'],
  ] as const)('최근 추천이 %s이면 해당 Markdown 응답을 반환한다', async (state, status, message) => {
    rankingState = state;
    const publicUrl = 'http://localhost/ko/ranking/recent';
    const rewrite = middleware(new NextRequest(publicUrl, { headers: { Accept: 'text/markdown' } }));
    expect(rewrite.headers.get('x-middleware-rewrite')).toBe('http://localhost/api/markdown/ko/ranking/recent');
    const response = await GET(...request(['ko', 'ranking', 'recent']));
    expect(response.status).toBe(status);
    expect(await response.text()).toContain(message);
  });
  it('상품 Markdown은 회사 이름을 다시 읽고 이전 응답을 공유 캐시에 보관하지 않는다', async () => {
    const before = await GET(...request(['ko', 'products', 'alpha']));
    expect(await before.text()).toContain('Alpha Labs');
    companyName = 'Alpha <Studio> & 팀';
    const after = await GET(...request(['ko', 'products', 'alpha']));
    expect(after.headers.get('Cache-Control')).toBe('no-store');
    const body = await after.text();
    expect(body).toContain('Alpha &lt;Studio&gt; &amp; 팀');
    expect(body).not.toContain('<Studio>');
    expect(fieldReads.filter(read => read === 'alpha.ownedCompany')).toHaveLength(2);
  });

  it('상품 Markdown 응답에서 닫는 괄호 뒤의 경로와 쿼리까지 링크에 포함한다', async () => {
    const response = await GET(...request(['ko', 'products', 'external-links']));
    expect(response.status).toBe(200);
    const rendered = new MarkdownIt().render(await response.text());
    expect(rendered).toContain(
      '<a href="https://alpha.example/start)more?edition=%28pro%29&amp;lang=ko">공식 사이트</a>'
    );
  });

  it.each([
    ['ko', '문서'],
    ['en', 'Documentation'],
  ])('%s 상품 문서는 이름을 비운 링크를 등록된 역할 이름으로 보여 준다', async (locale, label) => {
    const response = await GET(...request([locale, 'products', 'alpha']));
    expect(await response.text()).toContain(`- [${label}](https://alpha.example/help)`);
  });

  it('Markdown 목록은 257개 글을 끝까지 읽고 중간 오류에는 500으로 실패한다', async () => {
    magazineListState = 'many';
    const request = magazineRequest('ko', null, 'GET', true);
    const response = await GET(request.request, request.context);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('/ko/magazines/article-256');
    magazineListState = 'middle-error';
    const failed = await GET(request.request, request.context);
    expect(failed.status).toBe(500);
    expect(await failed.text()).not.toContain('/ko/magazines/article-0');
  });

  it.each(['ko', 'en'])('%s 목록의 Markdown 협상과 sibling에서 공개 글 링크를 제공한다', async locale => {
    for (const sibling of [false, true]) {
      const get = magazineRequest(locale, null, 'GET', sibling);
      const head = magazineRequest(locale, null, 'HEAD', sibling);
      const response = await GET(get.request, get.context);
      const headResponse = await HEAD(head.request, head.context);
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
      expect(response.headers.get('Vary')).toBe('Accept');
      expect(response.headers.get('Link')).toBe(
        sibling ? '<https://www.darun.io/ko/magazines>; rel="canonical"' : null
      );
      expect(response.headers.get('X-Robots-Tag')).toBe(sibling || locale === 'en' ? 'noindex, follow' : null);
      expect(headResponse.status).toBe(200);
      expect([...headResponse.headers]).toEqual([...response.headers]);
      expect(await headResponse.text()).toBe('');
      const rendered = new MarkdownIt({ html: true }).render(await response.text());
      expect(rendered).toContain(`href="https://www.darun.io/${locale}/magazines/review%2Emd"`);
      expect(rendered).toContain('Review [notes]');
      expect(rendered).toContain('&lt;img src=');
      expect(rendered).not.toContain('<img');
    }
  });

  it('빈 공개 목록은 200으로 안내한다', async () => {
    magazineListState = 'empty';
    const get = magazineRequest('en', null, 'GET', false);
    const empty = await GET(get.request, get.context);
    expect(empty.status).toBe(200);
    const body = await empty.text();
    expect(body).toContain('No articles have been published yet.');
    expect(body).toContain('https://www.darun.io/en/search/product');
  });

  it('목록 조회 오류는 500으로 전달한다', async () => {
    magazineListState = 'error';
    const get = magazineRequest('en', null, 'GET', false);
    expect((await GET(get.request, get.context)).status).toBe(500);
  });

  it.each([
    { path: ['products', 'alpha'] },
    { path: ['products', 'alpha', 'alternatives'] },
    { path: ['compare', 'alpha', 'beta'] },
    { path: ['magazines', 'design'] },
    { path: ['magazines'] },
  ])('GraphQL 전송의 404는 $path 문서의 조회 오류로 전달한다', async ({ path }) => {
    useGraphQLTransport(async () => new Response('Missing GraphQL endpoint', { status: 404 }));
    const get = await GET(...request(['en', ...path]));
    const head = await HEAD(...request(['en', ...path], false, 'HEAD'));
    expect(get.status).toBe(500);
    expect(head.status).toBe(500);
    expect(get.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
    expect(get.headers.get('Cache-Control')).toBe('no-store');
    expect(get.headers.get('X-Robots-Tag')).toBe('noindex, follow');
    expect([...head.headers]).toEqual([...get.headers]);
    const body = await get.text();
    expect(body).toContain('Please try again shortly.');
    expect(body).not.toContain('Missing GraphQL endpoint');
    expect(await head.text()).toBe('');
  });

  it.each(['closed', 'closed-no-successor'])('승인한 종료 안내만 Markdown으로 제공한다: %s', async slug => {
    const response = await GET(...request(['en', 'products', slug]));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = await response.text();
    expect(body).toContain('# Approved \\[Classic\\] discontinuation notice');
    expect(body).toContain('2026-11-30');
    const officialLink = new MarkdownIt()
      .parse(body, {})
      .flatMap(token => token.children ?? [])
      .find(token => token.type === 'link_open' && token.attrGet('href')?.startsWith('https://example.com/'));
    expect(officialLink?.attrGet('href')).toBe(officialNoticeUrl);
    expect(body).toContain('## Other alternatives');
    expect(body).toContain('/products/other');
    if (slug === 'closed') expect(body).toContain('/products/replacement');
    else {
      expect(body).toContain('No official successor has been confirmed.');
      expect(body).not.toContain('/products/replacement');
    }
  });

  it.each(['withdrawn', 'paused', 'unpublished'])('%s에 공개 Markdown 안내를 제공하지 않는다', async slug => {
    expect((await GET(...request(['en', 'products', slug]))).status).toBe(404);
  });

  it('지원하지 않는 상품 하위 경로는 GraphQL 조회 없이 404를 반환한다', async () => {
    const fetch = vi.fn(async () => new Response('Missing GraphQL endpoint', { status: 404 }));
    getClient.mockReturnValue(
      new ApolloClient({
        cache: new InMemoryCache(),
        link: new HttpLink({ uri: 'https://fixture.invalid/graphql', fetch }),
      })
    );
    const path = ['en', 'products', 'alpha', 'unsupported'];
    const get = await GET(...request(path));
    const head = await HEAD(...request(path, false, 'HEAD'));
    expect(get.status).toBe(404);
    expect(head.status).toBe(404);
    expect(await head.text()).toBe('');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    { httpStatus: 200, errors: [{ path: ['productBySlug'], extensions: { code: 'NOT_FOUND' } }], status: 404 },
    { httpStatus: 404, errors: [{ path: ['productBySlug'], extensions: { code: 'NOT_FOUND' } }], status: 500 },
    { httpStatus: 404, errors: [], status: 500 },
    { httpStatus: 400, errors: [{ path: ['productBySlug'], extensions: { code: 'NOT_FOUND' } }], status: 500 },
    {
      httpStatus: 200,
      errors: [{ path: ['productBySlug', 'company'], extensions: { code: 'NOT_FOUND' } }],
      status: 500,
    },
    {
      httpStatus: 200,
      errors: [
        { path: ['productBySlug'], extensions: { code: 'NOT_FOUND' } },
        { path: ['productBySlug', 'features'], extensions: { code: 'INTERNAL_SERVER_ERROR' } },
      ],
      status: 500,
    },
  ])(
    'GraphQL HTTP $httpStatus 및 응답 오류 $errors를 문서 상태 $status로 분류한다',
    async ({ httpStatus, errors, status }) => {
      useGraphQLTransport(async (_input, init) => {
        if (typeof init?.body !== 'string') throw new Error('Expected a GraphQL JSON request');
        if (JSON.parse(init.body).operationName === 'ProductDiscontinuationNoticeOnDetail') {
          return Response.json({ data: { productDiscontinuationNotice: null } });
        }
        return Response.json(
          {
            data: { productBySlug: null },
            ...(errors.length && {
              errors: errors.map(error => ({ message: 'Fixture GraphQL error', ...error })),
            }),
          },
          { status: httpStatus, headers: { 'Content-Type': 'application/graphql-response+json' } }
        );
      });
      const path = ['en', 'products', 'alpha'];
      const get = await GET(...request(path));
      const head = await HEAD(...request(path, false, 'HEAD'));
      expect(get.status).toBe(status);
      expect(head.status).toBe(status);
      expect(await head.text()).toBe('');
    }
  );

  it.each([
    { path: ['products', 'alpha'], field: 'alternativeDetails', type: 'Product', root: 'productBySlug' },
    { path: ['magazines', 'design'], field: 'featuredProducts', type: 'Magazine', root: 'magazineBySlug' },
  ])(
    '$path의 스키마 호환 재시도는 HTTP 400에서 유지하고 HTTP 404에서 중단한다',
    async ({ path, field, type, root }) => {
      const headers = { 'Content-Type': 'application/graphql-response+json' };
      const validationError = {
        message: `Cannot query field "${field}" on type "${type}".`,
        extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
      };
      const fetch = vi.fn<typeof globalThis.fetch>();
      useGraphQLTransport(fetch);

      fetch.mockImplementationOnce(async () => Response.json({ errors: [validationError] }, { status: 404, headers }));
      fetch.mockImplementation(async () => Response.json({ data: { [root]: null } }, { headers }));
      expect((await GET(...request(['en', ...path]))).status).toBe(500);
      expect(fetch).toHaveBeenCalledTimes(1);

      fetch.mockClear();
      fetch
        .mockResolvedValueOnce(Response.json({ errors: [validationError] }, { status: 400, headers }))
        .mockResolvedValueOnce(Response.json({ data: { [root]: null } }, { headers }));
      if (root === 'productBySlug') {
        fetch.mockResolvedValueOnce(Response.json({ data: { productDiscontinuationNotice: null } }, { headers }));
      }
      expect((await GET(...request(['en', ...path]))).status).toBe(404);
      expect(fetch).toHaveBeenCalledTimes(root === 'productBySlug' ? 3 : 2);
    }
  );

  it.each([
    ['ko', 'products', 'alpha'],
    ['en', 'products', 'alpha'],
    ['ko', 'compare', 'alpha', 'beta'],
    ['en', 'compare', 'alpha', 'beta'],
    ['ko', 'magazines', 'design'],
    ['en', 'magazines', 'design'],
  ])('%j의 실제 Markdown 응답에서 동일한 본문 의미를 보존한다', async (...path) => {
    const response = await GET(...request(path, true));
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
    const body = await response.text();
    expect(body).toContain(contentMarkdown);
    if (path[1] === 'compare') expect(body.split(contentMarkdown)).toHaveLength(3);
    const rendered = new MarkdownIt({ html: true }).render(body);
    expect(rendered.match(/<th>가격<\/th>/g) ?? []).toHaveLength(path[1] === 'compare' ? 2 : 1);
    const sections = path[1] === 'compare' ? rendered.split(/<h2>[12]\. /).slice(1) : [rendered];
    const cellPrefixes = path[1] === 'compare' ? ['alpha ', 'beta '] : [path[1] === 'products' ? 'alpha ' : ''];
    expect(sections).toHaveLength(cellPrefixes.length);
    for (const [index, prefix] of cellPrefixes.entries()) {
      expect(sections[index]).toContain(
        `<tr>\n<td>${prefix}A | B</td>\n<td><a href="https://example.com/price?currency=KRW%7CUSD&amp;plan=free">무료 | Free</a></td>\n</tr>`
      );
      const header = path[0] === 'ko' ? '열 1 · 행 1–2 · 머리글' : 'Column 1 · Row 1–2 · Header';
      expect(sections[index]).toContain(`<strong>${header}</strong> ${prefix}개인`);
    }
    expect(rendered).toContain('<code>a`&lt;img src=x onerror=alert(1)&gt;</code>');
    expect(rendered).not.toContain('<img src=x');
    expect(rendered).toContain('<h3><code>&lt;script&gt;alert(3)&lt;/script&gt;</code></h3>');
    expect(rendered).not.toContain('<script>');
  });

  describe.each(['ko', 'en'])('%s 매거진 Markdown', locale => {
    it('본문 아래 현재 서비스 이름과 주소를 저장 순서로 제공한다', async () => {
      const { request, context } = magazineRequest(locale, 'design', 'GET', false);
      const response = await GET(request, context);
      expect(response.status).toBe(200);
      const body = await response.text();
      const heading = locale === 'en' ? 'Services featured in this article' : '이 글에서 소개하는 서비스';
      expect(body).toContain(
        [
          `## ${heading}`,
          '',
          `- [Beta \\[updated\\] &lt;Plan&gt;\u00a0&amp;copy;](https://www.darun.io/${locale}/products/current%20beta)`,
          `- [Alpha](https://www.darun.io/${locale}/products/current-alpha)`,
        ].join('\n')
      );
      expect(body).toContain(`[예전 이름](https://www.darun.io/${locale}/products/current%20beta)과 삭제된 서비스`);
      expect(body.indexOf('본문')).toBeLessThan(body.indexOf(heading));
      const rendered = new MarkdownIt({ html: true }).render(body);
      expect(rendered).toContain(
        `<a href="https://www.darun.io/${locale}/products/current%20beta">Beta [updated] &lt;Plan&gt;\u00a0&amp;copy;</a>`
      );
    });

    it.each(magazineSlugs)('저장 slug %s의 원문과 한국어 canonical을 제공한다', async (slug, segment) => {
      const canonical = `https://www.darun.io/ko/magazines/${segment}`;
      const sibling = magazineRequest(locale, segment, 'GET', true);
      const accept = magazineRequest(locale, segment, 'GET', false);
      const siblingResponse = await GET(sibling.request, sibling.context);
      const acceptResponse = await GET(accept.request, accept.context);

      expect(siblingResponse.status).toBe(200);
      expect(acceptResponse.status).toBe(200);
      const body = await siblingResponse.text();
      expect(body).toContain(`Canonical URL: ${canonical}\n`);
      expect(body).toContain(`본문: ${slug.replace('#', '\\#')}`);
      expect(await acceptResponse.text()).toBe(body);
      expect(siblingResponse.headers.get('Link')).toBe(`<${canonical}>; rel="canonical"`);
      expect(siblingResponse.headers.get('X-Robots-Tag')).toBe('noindex, follow');
      expect(acceptResponse.headers.get('X-Robots-Tag')).toBe(locale === 'en' ? 'noindex, follow' : null);
    });

    it.each([
      ['design%23tools', 200],
      ['missing', 404],
      ['outage', 500],
    ])('%s GET과 HEAD의 상태 %i 및 헤더가 일치한다', async (segment, status) => {
      for (const sibling of [false, true]) {
        const get = magazineRequest(locale, segment, 'GET', sibling);
        const head = magazineRequest(locale, segment, 'HEAD', sibling);
        const getResponse = await GET(get.request, get.context);
        const headResponse = await HEAD(head.request, head.context);
        expect(getResponse.status).toBe(status);
        expect(headResponse.status).toBe(status);
        expect([...headResponse.headers]).toEqual([...getResponse.headers]);
        expect(await headResponse.text()).toBe('');
      }
    });
  });

  it.each(['ko', 'en'])('상품 상세는 %s 원문과 회사·실제 링크를 제공한다', async locale => {
    const response = await GET(...request([locale, 'products', 'alpha'], true));
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain('# Alpha 도구');
    expect(body).toContain('Alpha Labs');
    expect(body).toContain('태그');
    expect(body).toContain('기능 요약');
    expect(body).toContain('alpha 공개 본문');
    const officialLabel = locale === 'en' ? 'Official website' : '공식 사이트';
    expect(body).toContain(`[${officialLabel}](https://alpha.example/start)`);
    expect(body).not.toContain('Website:');
    expect(response.headers.get('Link')).toBe(`<https://www.darun.io/${locale}/products/alpha>; rel="canonical"`);
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, follow');
    expect(response.headers.get('Vary')).toBe('Accept');
    expect(response.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
  });

  it('회사 없는 상품도 정상 응답한다', async () => {
    const response = await GET(...request(['ko', 'products', 'beta']));
    expect(response.status).toBe(200);
    expect(await response.text()).not.toContain('## 회사 정보');
    expect(response.headers.get('X-Robots-Tag')).toBeNull();
  });

  it.each([
    ['ko', 'products', 'alpha', 'alternatives'],
    ['en', 'compare', 'alpha', 'beta'],
  ])('%j 경로는 상품과 대안의 목적지를 보존한다', async (...path) => {
    const response = await GET(...request(path));
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain('Alpha 도구');
    expect(body).toContain('[Beta 도구](https://www.darun.io/');
    expect(body).toContain('/products/beta)');
    if (path[1] === 'compare') expect(response.headers.get('X-Robots-Tag')).toBe('noindex, follow');
  });

  describe.each(['ko', 'en'])('%s 표현별 조회 범위', locale => {
    it.each([false, true])('대안은 필요한 관계만 조회한다 (미사용 관계 실패=%s)', async fail => {
      failRelations = fail;
      const response = await GET(...request([locale, 'products', 'alpha', 'alternatives'], true));
      expect(response.status).toBe(200);
      const body = await response.text();
      expect(body).toContain('Alpha 도구');
      expect(body).toContain(`[Beta 도구](https://www.darun.io/${locale}/products/beta) — 대안 요약`);
      expect(body).not.toContain('alpha 공개 본문');
      expect(body).toContain(`${locale === 'ko' ? '고른 이유' : 'Why we picked it'}:** &lt;example&gt; 팀에 적합`);
      expect(fieldReads).toEqual(['alpha.alternativeDetails']);
      const head = await HEAD(...request([locale, 'products', 'alpha', 'alternatives'], true));
      expect(head.status).toBe(200);
      expect([...head.headers]).toEqual([...response.headers]);
      expect(await head.text()).toBe('');
      expect(response.headers.get('Link')).toBe(
        `<https://www.darun.io/${locale}/products/alpha/alternatives>; rel="canonical"`
      );
    });

    it.each([false, true])('비교는 두 상품 본문과 등록된 기능을 제공한다 (기능 조회 실패=%s)', async fail => {
      failRelations = fail;
      const response = await GET(...request([locale, 'compare', 'alpha', 'beta']));
      expect(response.status).toBe(200);
      const body = await response.text();
      expect(body).toContain('alpha 공개 요약');
      expect(body).toContain('beta 공개 요약');
      expect(body).toContain('alpha 공개 본문');
      expect(body).toContain('beta 공개 본문');
      const sharedHeading = locale === 'ko' ? '### 둘 다 있는 기능' : '### Features both services have';
      const notice =
        locale === 'ko'
          ? '어울리는 경우, 아쉬운 점, 등록된 기능을 불러오지 못했습니다.'
          : 'Could not load who each service suits, drawbacks, and listed features.';
      if (fail) {
        expect(body).toContain(notice);
        expect(body).not.toContain(sharedHeading);
      } else {
        expect(body).toContain(`${sharedHeading}\n\n- **기능** — 기능 요약`);
        expect(body).not.toContain(notice);
      }
      expect(fieldReads.some(read => read.endsWith('.ownedCompany'))).toBe(false);
      const head = await HEAD(...request([locale, 'compare', 'alpha', 'beta']));
      expect(head.status).toBe(200);
      expect([...head.headers]).toEqual([...response.headers]);
      expect(await head.text()).toBe('');
      expect(response.headers.get('X-Robots-Tag')).toBe('noindex, follow');
    });

    it('대안이 없으면 GET과 HEAD 모두 noindex를 유지한다', async () => {
      const path = [locale, 'products', 'empty', 'alternatives'];
      const get = await GET(...request(path));
      const head = await HEAD(...request(path));
      expect(get.status).toBe(200);
      expect(head.status).toBe(200);
      expect([...head.headers]).toEqual([...get.headers]);
      expect(get.headers.get('X-Robots-Tag')).toBe('noindex, follow');
      expect(await get.text()).toContain(
        locale === 'ko' ? '등록된 대안 서비스가 없습니다.' : 'No alternatives available.'
      );
      expect(await head.text()).toBe('');
    });

    it('상세가 사용하는 관계의 실패는 오류로 유지한다', async () => {
      failRelations = true;
      const response = await GET(...request([locale, 'products', 'alpha']));
      expect(response.status).toBe(500);
      expect(fieldReads).toContain('alpha.tags');
    });

    it.each([
      { suffix: ['products', 'missing', 'alternatives'], status: 404 },
      { suffix: ['products', 'outage', 'alternatives'], status: 500 },
      { suffix: ['compare', 'alpha', 'missing'], status: 404 },
      { suffix: ['compare', 'outage', 'beta'], status: 500 },
    ])('필수 상품 조회의 $status 상태를 HEAD에서도 유지한다: $suffix', async ({ suffix, status }) => {
      const get = await GET(...request([locale, ...suffix], true));
      const head = await HEAD(...request([locale, ...suffix], true));
      expect(get.status).toBe(status);
      expect(head.status).toBe(status);
      expect([...head.headers]).toEqual([...get.headers]);
      expect(await head.text()).toBe('');
    });
  });

  it.each([
    ['ko', ko],
    ['en', en],
  ] as const)('%s 소개 문서는 화면의 네 절과 운영 주체, 문의 링크를 같은 문구로 담는다', async (locale, { About }) => {
    const response = await GET(...request([locale, 'about']));
    expect(response.status).toBe(200);
    const rendered = new MarkdownIt().render(await response.text());
    const escapeHtml = new MarkdownIt().utils.escapeHtml;

    expect(rendered).toContain(`<h1>${escapeHtml(About.title)}</h1>`);
    expect(rendered).toContain(`<p>${escapeHtml(About.subtitle)}</p>`);
    for (const { title, description } of [...Object.values(About.sections), About.contact]) {
      expect(rendered).toContain(`<h2>${escapeHtml(title)}</h2>\n<p>${escapeHtml(description)}</p>`);
    }
    expect(rendered).toContain(`<a href="${SUBMIT_FORM_URL}">${escapeHtml(About.contact.link)}</a>`);
    expect(rendered).not.toMatch(/[{}]|&lt;/);
  });

  it('카테고리 문서는 여러 페이지의 상품을 마지막까지 싣는다', async () => {
    categoryPages = {
      first: { slugs: ['one'], next: 'A' },
      A: { slugs: ['two'], next: 'B' },
      B: { slugs: ['three'], next: null },
    };
    const response = await GET(...request(['ko', 'categories', 'category-1']));
    expect(response.status).toBe(200);
    const body = await response.text();
    for (const slug of ['one', 'two', 'three']) expect(body).toContain(`/ko/products/${slug})`);
    expect(categoryReads).toEqual(['first', 'A', 'B']);
  });

  it('카테고리의 마지막 페이지가 비어 있어도 앞에서 읽은 상품을 싣는다', async () => {
    categoryPages = { first: { slugs: ['one'], next: 'A' }, A: { slugs: [], next: null } };
    const response = await GET(...request(['ko', 'categories', 'category-1']));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('/ko/products/one)');
  });

  it.each([
    [
      '커서가 A→B→A로 되돌아오면',
      {
        first: { slugs: ['one'], next: 'A' },
        A: { slugs: ['two'], next: 'B' },
        B: { slugs: ['three'], next: 'A' },
      },
      ['first', 'A', 'B'],
    ],
    [
      '빈 페이지 뒤에 다음 페이지가 있다고 하면',
      {
        first: { slugs: ['one'], next: 'A' },
        A: { slugs: [], next: 'B' },
        B: { slugs: ['three'], next: null },
      },
      ['first', 'A'],
    ],
  ] satisfies [string, Record<string, CategoryPage>, string[]][])(
    '카테고리 상품의 %s 더 조회하지 않고 오류를 알린다',
    async (_state, pages, reads) => {
      categoryPages = pages;
      const client = getClient();
      const readQuery = client.query.bind(client);
      const cursors: unknown[] = [];
      // A repeated page can come from the client cache, so an endless read never reaches the resolver.
      vi.spyOn(client, 'query').mockImplementation(options => {
        if (options.variables && 'after' in options.variables) cursors.push(options.variables.after ?? 'first');
        return cursors.length > 10 ? Promise.reject(new Error('too many category pages')) : readQuery(options);
      });
      const response = await GET(...request(['ko', 'categories', 'category-1']));
      expect(response.status).toBe(500);
      expect(await response.text()).not.toContain('/ko/products/one)');
      expect(cursors).toEqual(reads);
    }
  );

  it.each(['ko', 'en'])('%s 홈 문서는 카테고리 화면에 나오는 카테고리를 모두 싣는다', async locale => {
    const response = await GET(...request([locale], true));
    expect(response.status).toBe(200);
    const slugs = [...(await response.text()).matchAll(/\/categories\/([^)]+)\)/g)].map(([, slug]) => slug);
    expect(slugs.toSorted()).toEqual(publicCategories.map(({ slug }) => slug).toSorted());
  });

  describe('llms.txt', () => {
    const section = (heading: string) => llmsText.split(`## ${heading}\n`)[1]?.split('\n## ')[0] ?? '';
    const addresses = (text: string) => text.match(/https:\/\/www\.darun\.io\/[^\s)`]+/g) ?? [];
    const open = async (address: string, accept: string) => {
      const request = new NextRequest(address, { headers: { Accept: accept } });
      expect(unstable_doesMiddlewareMatch({ config, url: request.url })).toBe(true);
      const rewrite = middleware(request)?.headers.get('x-middleware-rewrite');
      if (!rewrite) return 'html';
      const params = matchMarkdownRoute(new URL(rewrite).pathname);
      if (!params || !Array.isArray(params.path)) throw new Error(`No Markdown route for ${rewrite}`);
      return (await GET(request, { params: Promise.resolve({ path: params.path }) })).status;
    };
    const markdownAddresses = addresses(section('Markdown Documents'));
    const htmlOnlyAddresses = addresses(section('HTML-Only Pages'));

    it('Markdown으로 받을 수 있다고 적은 문서 종류는 두 언어 모두 .md 주소로 열린다', async () => {
      expect(markdownAddresses).toHaveLength(10);
      const examples = markdownAddresses.map(address =>
        address
          .replace('/products/{slug}', '/products/alpha')
          .replace('/categories/{slug}', '/categories/category-0')
          .replace('/compare/{slug1}/{slug2}', '/compare/alpha/beta')
          .replace('/magazines/{slug}', '/magazines/design')
      );
      for (const example of [...examples, ...examples.map(address => address.replace('.io/ko', '.io/en'))]) {
        expect(example).toMatch(/^[^{}]+\.md$/);
        expect([example, await open(example, '*/*')]).toEqual([example, 200]);
      }
    });

    it('HTML로만 있다고 적은 화면은 Markdown을 요청해도 HTML로 답하고 .md 주소가 없다', async () => {
      for (const locale of ['ko', 'en']) {
        expect(htmlOnlyAddresses).toContain(`https://www.darun.io/${locale}/categories`);
        expect(htmlOnlyAddresses).toContain(`https://www.darun.io/${locale}/recent`);
      }
      for (const address of htmlOnlyAddresses) {
        const example = address.replace(/\{[^}]+\}/g, 'notes');
        expect([example, await open(example, 'text/markdown')]).toEqual([example, 'html']);
        expect([example, await open(`${example}.md`, '*/*')]).toEqual([example, 404]);
      }
    });

    it('순위 설명은 화면처럼 추천 수와 등록 시점을 함께 적는다', () => {
      const rankings = llmsText.split('\n').filter(line => line.includes('/ranking)'));
      expect(rankings).toHaveLength(2);
      for (const line of rankings) expect(line).toContain('votes and publication recency');
    });
  });

  it.each([
    {
      path: ['ko', 'compare', 'alpha', 'alpha'],
      title: '서로 다른 서비스를 골라 주세요',
      description: '양쪽 모두 ‘Alpha 도구’입니다. 등록된 대안 중에서 비교할 다른 서비스를 골라 보세요.',
      link: '[Alpha 도구 대안 보기](https://www.darun.io/ko/products/alpha/alternatives)',
    },
    {
      path: ['en', 'compare', 'former-alpha', 'alpha'],
      title: 'Pick a different service to compare',
      description: 'Both sides are ‘Alpha 도구’. Pick a listed alternative to compare it with.',
      link: '[See Alpha 도구 alternatives](https://www.darun.io/en/products/alpha/alternatives)',
    },
  ])(
    '$path가 같은 서비스이면 본문을 되풀이하지 않고 대안 문서로 안내한다',
    async ({ path, title, description, link }) => {
      const get = await GET(...request(path, true));
      const head = await HEAD(...request(path, true));
      expect(get.status).toBe(200);
      expect(get.headers.get('X-Robots-Tag')).toBe('noindex, follow');
      expect([...head.headers]).toEqual([...get.headers]);
      expect(await get.text()).toBe(
        [`# ${title}`, '', `Canonical URL: https://www.darun.io/${path.join('/')}`, '', description, '', link].join(
          '\n'
        )
      );
    }
  );

  it.each([
    {
      path: ['ko', 'compare', 'alpha', 'missing'],
      title: '비교할 서비스를 찾지 못했습니다',
      description: '‘missing’ 서비스는 아직 등록되지 않았습니다. 등록된 대안 중에서 비교할 서비스를 골라 보세요.',
      alternatives: 'Alpha 도구 대안 보기',
    },
    {
      path: ['ko', 'compare', 'missing', 'alpha'],
      title: '비교할 서비스를 찾지 못했습니다',
      description: '‘missing’ 서비스는 아직 등록되지 않았습니다. 등록된 대안 중에서 비교할 서비스를 골라 보세요.',
      alternatives: 'Alpha 도구 대안 보기',
    },
    {
      path: ['en', 'compare', 'missing', 'alpha'],
      title: 'We couldn’t find a service to compare',
      description: '‘missing’ isn’t listed yet. Pick a listed alternative to compare instead.',
      alternatives: 'See Alpha 도구 alternatives',
    },
  ])(
    '$path에서 한쪽만 없으면 404로 답하며 등록된 서비스의 상세와 대안을 안내한다',
    async ({ path, title, description, alternatives }) => {
      const productUrl = `https://www.darun.io/${path[0]}/products/alpha`;
      const get = await GET(...request(path));
      expect(get.status).toBe(404);
      expect(get.headers.get('X-Robots-Tag')).toBe('noindex, follow');
      expect(await get.text()).toBe(
        [
          `# ${title}`,
          '',
          description,
          '',
          `- [Alpha 도구](${productUrl})`,
          `- [${alternatives}](${productUrl}/alternatives)`,
        ].join('\n')
      );
    }
  );

  it.each([
    ['둘 다 없으면', ['ko', 'compare', 'missing', 'missing']],
    ['없는 쪽이 서비스 주소 모양이 아니면', ['ko', 'compare', 'alpha', unregisteredFreeText]],
    ['없는 쪽 주소가 너무 길면', ['ko', 'compare', unregisteredLongSlug, 'alpha']],
  ])('비교 주소에서 %s 일반 404 문서로 답한다', async (_state, path) => {
    const get = await GET(...request(path));
    expect(get.status).toBe(404);
    const body = await get.text();
    expect(body).toContain('# 페이지를 찾을 수 없습니다');
    expect(body).not.toContain('Alpha 도구');
  });

  it.each([
    ['/ko/한글', '페이지를 찾을 수 없습니다'],
    ['/ko/products/한글', '페이지를 찾을 수 없습니다'],
    ['/en/products/한글', 'Page Not Found'],
    ['/ko/products/한글/alternatives', '페이지를 찾을 수 없습니다'],
    ['/ko/categories/한글', '페이지를 찾을 수 없습니다'],
    ['/ko/compare/한글/alpha', '페이지를 찾을 수 없습니다'],
  ])('한글이 든 없는 주소 %s.md는 오류 대신 404 문서로 답한다', async (pathname, title) => {
    const request = new NextRequest(`http://localhost${pathname}.md`);
    const rewrite = middleware(request);
    request.headers.set('x-darun-sibling-md', '1');
    const params = matchMarkdownRoute(new URL(rewrite.headers.get('x-middleware-rewrite')!).pathname);
    if (!params || !Array.isArray(params.path)) throw new Error(`No Markdown route for ${pathname}`);
    const context = { params: Promise.resolve({ path: params.path }) };
    const get = await GET(request, context);
    expect(get.status).toBe(404);
    expect(get.headers.get('Link')).toBe(`<https://www.darun.io${encodeURI(pathname)}>; rel="canonical"`);
    expect(await get.text()).toContain(`# ${title}`);
    expect([...(await HEAD(request, context)).headers]).toEqual([...get.headers]);
  });

  it.each(['한글', encodeURIComponent('한글')])(
    '주소 조각이 %s로 들어와도 대표 주소를 한 번만 encode한다',
    async segment => {
      const response = await GET(...request(['ko', 'products', segment], true));
      expect(response.status).toBe(404);
      expect(response.headers.get('Link')).toBe(
        '<https://www.darun.io/ko/products/%ED%95%9C%EA%B8%80>; rel="canonical"'
      );
    }
  );

  it('점이 든 서비스의 대표 주소는 그대로 둔다', async () => {
    const response = await GET(...request(['ko', 'products', 'linear.app'], true));
    expect(response.headers.get('Link')).toBe('<https://www.darun.io/ko/products/linear.app>; rel="canonical"');
  });

  it.each([
    { path: ['ko', 'products', 'alpha'], status: 200 },
    { path: ['ko', 'products', 'alpha', 'alternatives'], status: 200 },
    { path: ['en', 'compare', 'alpha', 'beta'], status: 200 },
    { path: ['ko', 'products', 'missing'], status: 404 },
    { path: ['ko', 'compare', 'alpha', 'missing'], status: 404 },
    { path: ['en', 'products', 'outage'], status: 500 },
  ])('HEAD는 $path GET의 상태 $status와 헤더를 유지한다', async ({ path, status }) => {
    const get = await GET(...request(path, true));
    const head = await HEAD(...request(path, true));
    expect(get.status).toBe(status);
    expect(head.status).toBe(status);
    expect([...head.headers]).toEqual([...get.headers]);
    expect(await head.text()).toBe('');
    expect(await get.text()).not.toBe('');
  });
});
