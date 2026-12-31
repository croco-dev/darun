import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/client';
import { SchemaLink } from '@apollo/client/link/schema';
import { createTranslator } from 'next-intl';
import { createElement, type ComponentProps, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { UrlObject } from 'node:url';
import Page, { generateMetadata } from '../app/[locale]/magazines/page';
import { GET as getMagazineFeed } from '../app/magazines/rss.xml/route';
import en from '../messages/en.json';
import ko from '../messages/ko.json';

const { getClient } = vi.hoisted(() => ({ getClient: vi.fn() }));
vi.mock('../app/getServerClient', () => ({ getClient }));
vi.mock('@darun/ui-layout', () => ({ Layout: ({ children }: { children: ReactNode }) => children }));
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale, namespace }: { locale: string; namespace: 'Common' | 'Magazine.index' }) =>
    createTranslator({ locale, namespace, messages: locale === 'en' ? en : ko }),
}));
vi.mock('../i18n/navigation', async () => {
  const { formatUrl } = await import('next/dist/shared/lib/router/utils/format-url.js');
  return {
    Link: ({ href, ...props }: Omit<ComponentProps<'a'>, 'href'> & { href: string | UrlObject }) =>
      createElement('a', { ...props, href: typeof href === 'string' ? href : formatUrl(href) }),
  };
});

const { buildSchema, GraphQLError } = createRequire(import.meta.url)('graphql') as typeof import('graphql');
const schema = buildSchema(readFileSync(new URL('../../graphql-api/schema.graphql', import.meta.url), 'utf8'));
const props = (locale: string) => ({ params: Promise.resolve({ locale }) });

function mockPublishedList(
  publishedMagazines: (args: { first: number; after?: string; usageOnly?: boolean }) => unknown
) {
  getClient.mockReturnValue(
    new ApolloClient({
      cache: new InMemoryCache(),
      link: new SchemaLink({
        schema,
        validate: true,
        rootValue: {
          publishedMagazines: (args: { first: number; after?: string; usageOnly?: boolean }) => {
            const result = publishedMagazines(args);
            return Array.isArray(result)
              ? {
                  edges: result.map(node => ({ node })),
                  pageInfo: { hasNextPage: false, endCursor: null },
                }
              : result;
          },
        },
      }),
    })
  );
}

describe('public magazine index', () => {
  it('실사용 기록의 작업을 보여 주고 이전 페이지 링크에 필터를 유지한다', async () => {
    mockPublishedList(args => {
      expect(args).toMatchObject({ first: 24, usageOnly: true });
      return {
        edges: [
          {
            node: {
              id: 'review',
              slug: 'guide',
              title: '협업 리뷰',
              summary: null,
              backgroundImageUrl: '',
              usageRecord: { work: '외부 게스트 10명과 협업' },
            },
          },
        ],
        pageInfo: { hasNextPage: true, endCursor: 'only-reviews' },
      };
    });
    const html = renderToStaticMarkup(await Page({ ...props('ko'), searchParams: Promise.resolve({ usage: '1' }) }));
    expect(html).toContain('확인한 작업: 외부 게스트 10명과 협업');
    expect(html).toContain('after=only-reviews&amp;usage=1');
    expect(html).toContain('href="/magazines"');
  });

  it('변경 목록은 최초 발행일과 별도로 한국 시각의 변경일과 이유, 원문 주소를 보여 준다', async () => {
    mockPublishedList(args => {
      expect(args).toMatchObject({ changedOnly: true });
      return [
        {
          id: 'one',
          slug: 'guide',
          title: 'Guide',
          summary: null,
          backgroundImageUrl: '',
          changedAt: '2026-10-11T15:20:00Z',
          changeReason: '가격 변경',
        },
      ];
    });
    const html = renderToStaticMarkup(await Page({ ...props('ko'), searchParams: Promise.resolve({ changed: '1' }) }));
    expect(html).toContain('가격 변경');
    expect(html).toContain('<time dateTime="2026-10-11T15:20:00Z">2026. 10. 12.</time>');
    expect(html).toContain('href="/ko/magazines/guide"');
  });
  it.each([
    ['같은 값이 반복된 커서', { after: ['next', 'other'] }, { after: 'next' }],
    ['빈 작성자', { author: '' }, { first: 24 }],
  ])('%s가 든 주소도 목록을 보여 준다', async (_case, searchParams, expected) => {
    mockPublishedList(args => {
      expect(args).toMatchObject(expected);
      return [{ id: 'one', slug: 'guide', title: 'Guide', summary: null, backgroundImageUrl: '' }];
    });
    const html = renderToStaticMarkup(await Page({ ...props('ko'), searchParams: Promise.resolve(searchParams) }));

    expect(html).toContain('href="/ko/magazines/guide"');
  });

  it.each(['ko', 'en'])('links to all published entries in %s without reading article bodies', async locale => {
    const articles = ['design%2Bnotes', '비교', 'workflow.md', 'tools'].map((slug, index) => ({
      id: String(index),
      slug,
      title: `Published article ${index}`,
      summary: index === 0 ? 'Article summary' : null,
      backgroundImageUrl: '',
      content: () => {
        throw new Error('The index must not resolve an article body');
      },
    }));
    mockPublishedList(() => articles);

    const html = renderToStaticMarkup(await Page(props(locale)));

    const feedLabel = locale === 'ko' ? 'RSS 구독' : 'Subscribe via RSS';
    expect(html).toMatch(new RegExp(`<a[^>]*href="/magazines/rss\\.xml"[^>]*>${feedLabel}</a>`));
    expect(html).toContain(`href="/${locale}/magazines/design%252Bnotes"`);
    expect(html).toContain(`href="/${locale}/magazines/%EB%B9%84%EA%B5%90"`);
    expect(html).toContain(`href="/${locale}/magazines/workflow%2Emd"`);
    expect(html).toContain(`href="/${locale}/magazines/tools"`);
    expect(html).toContain('Published article 3');
    expect(html).toContain('Article summary');
    const metadata = await generateMetadata(props(locale));
    expect(metadata.alternates?.canonical).toBe('https://www.darun.io/ko/magazines');
    expect(metadata.alternates?.types).toMatchObject({
      'application/rss+xml': [{ url: 'https://www.darun.io/magazines/rss.xml', title: '다른 매거진' }],
      'text/markdown': `https://www.darun.io/${locale}/magazines.md`,
    });
    expect(metadata.robots).toEqual(locale === 'en' ? { index: false, follow: true } : undefined);
  });

  it('renders uploaded covers without sending readers to other image hosts', async () => {
    const covers = [
      'https://res.cloudinary.com/demo/image/upload/cover.png',
      'https://res.cloudinary.com.example.org/tracker.png',
      '//example.org/protocol-relative.png',
      'https://res.cloudinary.com:8443/other-port.png',
      'blob:https://res.cloudinary.com/cover',
    ];
    mockPublishedList(() =>
      covers.map((backgroundImageUrl, index) => ({
        id: String(index),
        slug: `article-${index}`,
        title: `Published article ${index}`,
        summary: null,
        backgroundImageUrl,
      }))
    );

    const html = renderToStaticMarkup(await Page(props('ko')));
    expect(html).toContain(`src="${covers[0]}"`);
    for (const rejectedCover of covers.slice(1)) {
      expect(html).not.toContain(rejectedCover);
    }
    expect(html).toContain('Published article 4');
  });

  it('shows an empty state only when the public query succeeds with an empty list', async () => {
    mockPublishedList(() => []);
    const html = renderToStaticMarkup(await Page(props('en')));
    expect(html).toContain('No articles have been published yet.');
    // The empty state offers one next step, and the RSS link waits until there is an article to follow.
    expect(html).toContain('href="/ranking"');
    expect(html).not.toContain('RSS');

    mockPublishedList(() => {
      throw new Error('List query unavailable');
    });
    await expect(Page(props('en'))).rejects.toThrow('List query unavailable');
  });
  it('한 번에 24개만 요청하고 불투명 커서로 다음 글과 최신 글 링크를 제공한다', async () => {
    const requests: { first: number; after?: string }[] = [];
    mockPublishedList(args => {
      requests.push(args);
      const next = args.after === 'opaque+/=&';
      return {
        edges: [
          {
            node: {
              id: next ? 'last' : 'first',
              slug: next ? 'last' : 'first',
              title: next ? 'Last article' : 'First article',
              summary: null,
              backgroundImageUrl: '',
            },
          },
        ],
        pageInfo: { hasNextPage: !next, endCursor: next ? null : 'opaque+/=&' },
      };
    });
    const firstPage = renderToStaticMarkup(await Page(props('en')));
    expect(firstPage).toContain('href="/magazines?after=opaque%2B%2F%3D%26"');
    expect(firstPage).toContain('Older articles');
    const html = renderToStaticMarkup(
      await Page({
        ...props('en'),
        searchParams: Promise.resolve({ after: 'opaque+/=&' }),
      })
    );
    expect(html).toContain('Last article');
    expect(html).not.toContain('First article');
    expect(html).toContain('href="/magazines">Back to latest articles');
    expect(html).not.toContain('Older articles');
    expect(requests).toEqual([
      { first: 24, after: null },
      { first: 24, after: 'opaque+/=&' },
    ]);
  });
  it.each([
    [{}, '/magazines'],
    [{ author: 'writer' }, '/magazines?author=writer'],
    [{ changed: '1' }, '/magazines?changed=1'],
    [{ usage: '1' }, '/magazines?usage=1'],
  ])('다른 조건의 커서가 거절되면 고른 조건(%j)의 첫 화면으로 가는 링크를 보여 준다', async (filters, href) => {
    const requests: object[] = [];
    mockPublishedList(args => {
      requests.push(args);
      if (args.after)
        throw new GraphQLError('Invalid magazine cursor', { extensions: { code: 'pagination/invalid-cursor' } });
      return [{ id: 'one', slug: 'guide', title: 'Guide', summary: null, backgroundImageUrl: '' }];
    });
    const render = async (searchParams: object) =>
      renderToStaticMarkup(await Page({ ...props('ko'), searchParams: Promise.resolve(searchParams) }));

    const rejected = await render({ ...filters, after: 'cursor-from-other-list' });
    expect(rejected).toContain('이 페이지 주소는 더 이상 쓸 수 없습니다.');
    expect(rejected).toMatch(new RegExp(`<a[^>]*href="${href.replace('?', '\\?')}"[^>]*>최신 글로 돌아가기</a>`));
    expect(rejected).not.toContain('cursor-from-other-list');

    expect(await render(filters)).toContain('href="/ko/magazines/guide"');
    expect(requests[1]).toEqual({ ...requests[0], after: null });
  });

  it.each([{}, { author: 'writer' }, { changed: '1' }, { usage: '1' }])(
    '커서가 있어도 서버 실패는 첫 화면으로 돌리지 않는다 (%j)',
    async filters => {
      mockPublishedList(() => {
        throw new Error('database unavailable');
      });
      await expect(
        Page({ ...props('ko'), searchParams: Promise.resolve({ ...filters, after: 'next' }) })
      ).rejects.toThrow('database unavailable');
    }
  );

  it.each(['application/json', 'application/graphql-response+json'])(
    '이전 API에서 작성자 필터를 지원하지 않으면 전체 목록으로 돌아갈 수 있다 (%s)',
    async mediaType => {
      const fetch = vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              errors: [
                {
                  message: 'Unknown argument "authorId" on field "Query.publishedMagazines".',
                  extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
                },
              ],
            }),
            { status: 400, headers: { 'Content-Type': mediaType } }
          )
      );
      const client = new ApolloClient({
        cache: new InMemoryCache(),
        link: new HttpLink({ uri: 'http://127.0.0.1/graphql', fetch }),
      });
      getClient.mockReturnValue(client);
      try {
        const html = renderToStaticMarkup(
          await Page({
            ...props('en'),
            searchParams: Promise.resolve({ author: 'writer', after: 'cursor' }),
          })
        );
        expect(html).toContain('Articles by this author are temporarily unavailable.');
        expect(html).toContain('href="/magazines">All magazine articles');
        expect(html).not.toContain('Back to latest articles');
        expect(fetch).toHaveBeenCalledTimes(1);
      } finally {
        client.stop();
      }
    }
  );
});

describe('public magazine RSS feed', () => {
  it('syndicates the latest public page and keeps each item’s identity and date through edits', async () => {
    const publishedAt = '2026-05-23T12:34:56.000Z';
    const article = {
      id: 'magazine-2',
      slug: '비교.md',
      title: '비교 & <도구> 📚',
      summary: '문자 & <b>요약</b>',
      publishedAt,
    };
    mockPublishedList(({ first }) => {
      expect(first).toBe(24);
      return [
        article,
        {
          id: 'magazine-1',
          slug: 'older',
          title: '이전 글',
          summary: null,
          publishedAt: '2026-05-21T10:00:00.000Z',
        },
      ];
    });

    const response = await getMagazineFeed();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/rss+xml; charset=utf-8');
    expect(getClient).toHaveBeenLastCalledWith({ static: true });
    const xml = await response.text();
    expect(xml).toContain('<language>ko</language>');
    expect(xml).toContain('<title>비교 &amp; &lt;도구&gt; 📚</title>');
    expect(xml).toContain('<description>문자 &amp;amp; &amp;lt;b&amp;gt;요약&amp;lt;/b&amp;gt;</description>');
    expect(xml).toContain('<link>https://www.darun.io/ko/magazines/%EB%B9%84%EA%B5%90%2Emd</link>');
    expect([...xml.matchAll(/<guid isPermaLink="false">([^<]+)<\/guid>/g)].map(([, guid]) => guid)).toEqual([
      'urn:darun:magazine:magazine-2',
      'urn:darun:magazine:magazine-1',
    ]);

    article.title = '다듬은 제목';
    article.slug = 'revised';
    const editedXml = await (await getMagazineFeed()).text();
    expect(editedXml).toContain('<title>다듬은 제목</title>');
    expect(editedXml).toContain('<link>https://www.darun.io/ko/magazines/revised</link>');
    const identity =
      '<guid isPermaLink="false">urn:darun:magazine:magazine-2</guid><pubDate>Sat, 23 May 2026 12:34:56 GMT</pubDate>';
    expect(xml).toContain(identity);
    expect(editedXml).toContain(identity);
  });

  it('returns a cache-safe error for a failed lookup and a feed for a genuinely empty list', async () => {
    mockPublishedList(() => {
      throw new Error('Private upstream failure');
    });
    const failed = await getMagazineFeed();
    expect(failed.status).toBe(503);
    expect(failed.headers.get('cache-control')).toBe('no-store');
    const failureBody = await failed.text();
    expect(failureBody).not.toContain('<rss');
    expect(failureBody).not.toContain('Private upstream failure');

    mockPublishedList(() => []);
    const empty = await getMagazineFeed();
    expect(empty.status).toBe(200);
    const emptyBody = await empty.text();
    expect(emptyBody).toContain('<rss version="2.0"');
    expect(emptyBody).not.toContain('<item>');
  });
});
