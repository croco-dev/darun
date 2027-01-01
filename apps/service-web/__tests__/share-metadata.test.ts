import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { print } from 'graphql';
import type { Metadata } from 'next';
import { createTranslator } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as aboutPage from '../app/[locale]/about/page';
import * as actionsPage from '../app/[locale]/actions/page';
import * as categoriesPage from '../app/[locale]/categories/page';
import * as comparePage from '../app/[locale]/compare/[slug1]/[slug2]/page';
import * as featureDiscoveryPage from '../app/[locale]/feature-discovery/page';
import * as goalPage from '../app/[locale]/goals/[goal]/page';
import * as magazinesPage from '../app/[locale]/magazines/page';
import * as alternativesPage from '../app/[locale]/products/[slug]/alternatives/page';
import * as productPage from '../app/[locale]/products/[slug]/page';
import * as rankingPage from '../app/[locale]/ranking/page';
import * as rankingRecentPage from '../app/[locale]/ranking/recent/page';
import * as recentPage from '../app/[locale]/recent/page';
import * as recentReleasesPage from '../app/[locale]/recent/releases/page';
import * as searchProductPage from '../app/[locale]/search/product/page';
import * as workExamplesPage from '../app/[locale]/work-examples/page';
import { getClient } from '../app/getServerClient';
import { defaultShareImages, SITE_COPY } from '../lib/seo/metadata';
import ko from '../messages/ko.json';

vi.mock('../app/getServerClient', () => ({ getClient: vi.fn() }));
vi.mock('next-intl/navigation', () => ({ createNavigation: () => ({ Link: 'a' }) }));
vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: async ({ namespace }: { namespace: 'recentArchive' }) =>
    createTranslator({ locale: 'ko', namespace, messages: ko }),
}));

type Page = { generateMetadata: (props: never) => Promise<Metadata> };
const pages: [string, Page, Record<string, string>?][] = [
  ['about', aboutPage],
  ['actions', actionsPage],
  ['categories', categoriesPage],
  ['feature-discovery', featureDiscoveryPage],
  ['goals/team-wiki', goalPage, { goal: 'team-wiki' }],
  ['magazines', magazinesPage],
  ['ranking', rankingPage],
  ['ranking/recent', rankingRecentPage],
  ['recent', recentPage],
  ['recent/releases', recentReleasesPage],
  ['search/product', searchProductPage],
  ['work-examples', workExamplesPage],
];

describe('공유 미리보기', () => {
  it.each(pages)('%s 화면을 공유하면 그 화면의 제목과 이미지가 나온다', async (_path, page, params) => {
    const metadata = await page.generateMetadata({ params: Promise.resolve({ locale: 'ko', ...params }) } as never);

    for (const preview of [metadata.openGraph, metadata.twitter]) {
      expect(preview?.title).toBe(metadata.title);
      expect(preview?.description).toBeTruthy();
      expect(preview?.images).toHaveLength(1);
    }
    expect(metadata.openGraph?.siteName).toBe('다른(darun)');
  });

  it.each(pages.filter(([path]) => path !== 'about'))(
    '%s 화면의 제목에 사이트 이름이, 설명에 그 화면의 내용이 나온다',
    async (_path, page, params) => {
      const metadata = await page.generateMetadata({ params: Promise.resolve({ locale: 'ko', ...params }) } as never);
      expect(metadata.title).toMatch(/ - 다른$/);
      expect(metadata.description).toBeTruthy();
      expect(metadata.description).not.toBe(SITE_COPY.ko.description);
      expect(metadata.openGraph?.description).toBe(metadata.description);
    }
  );

  it.each(['노션', 'Google 캘린더', 'Notion (노션)', 'GitHub'])(
    '‘%s’ 뒤에 받침에 따라 틀릴 수 있는 조사를 붙이지 않는다',
    async name => {
      vi.mocked(getClient).mockReturnValue({
        query: async () => ({
          data: {
            product1: { id: '1', name },
            product2: { id: '2', name },
            productBySlug: { name, alternativeDetails: [{ product: { id: '3', name } }] },
          },
        }),
      } as unknown as ReturnType<typeof getClient>);
      const params = Promise.resolve({ locale: 'ko', slug: 'one', slug1: 'one', slug2: 'two' });
      const metadata = await Promise.all([
        comparePage.generateMetadata({ params }),
        alternativesPage.generateMetadata({ params, searchParams: Promise.resolve({}) }),
        searchProductPage.generateMetadata({ params, searchParams: Promise.resolve({ query: name }) }),
      ]);
      for (const { description } of metadata) {
        expect(description).toContain(name);
        expect(description?.split(name).slice(1).join('\n')).not.toMatch(/^’?(과|와|을|를|은|는|이|가)( |$)/m);
      }
    }
  );

  it.each([
    ['ko', 'AT&T', 'AT&T 검색 결과 - 다른', '‘AT&T’ 서비스 검색 결과입니다.'],
    ['en', "McDonald's", "McDonald's Search Results - Darun", "Search results for McDonald's on Darun."],
  ])('%s 검색 화면의 제목과 공유 정보에 %s를 입력한 그대로 쓴다', async (locale, query, title, description) => {
    const metadata = await searchProductPage.generateMetadata({
      params: Promise.resolve({ locale }),
      searchParams: Promise.resolve({ query }),
    });

    for (const shown of [metadata, metadata.openGraph, metadata.twitter]) {
      expect(shown).toMatchObject({ title, description });
    }
  });

  it('서비스 상세의 제목과 설명을 만들 때 쓰지 않는 소개 글은 요청하지 않는다', async () => {
    const query = vi.fn(async () => ({
      data: { productBySlug: { id: '1', name: 'Notion', summary: '메모', tags: [] } },
    }));
    vi.mocked(getClient).mockReturnValue({ query } as unknown as ReturnType<typeof getClient>);

    const metadata = await productPage.generateMetadata({ params: Promise.resolve({ locale: 'ko', slug: 'notion' }) });

    expect(metadata.description).toBe('메모');
    const [[request]] = query.mock.calls as unknown as [[Parameters<ReturnType<typeof getClient>['query']>[0]]];
    expect(print(request.query)).not.toMatch(/\bdescription\b/);
  });

  describe('비교 화면', () => {
    const registered = { id: '1', name: 'Notion' };
    const open = (locale: string, slug1: string, slug2: string) => {
      const find = (slug: string) => (slug === 'notion' ? registered : null);
      vi.mocked(getClient).mockReturnValue({
        query: async () => ({ data: { product1: find(slug1), product2: find(slug2) } }),
      } as unknown as ReturnType<typeof getClient>);
      return { params: Promise.resolve({ locale, slug1, slug2 }) };
    };
    const notFoundError = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' };

    it.each([
      ['둘 다 등록되지 않은 주소', 'aaa-x', 'bbb-x'],
      ['문장을 적은 주소', 'call%20me%20now', 'notion'],
      ['뒤쪽에 문장을 적은 주소', 'notion', 'call%20me%20now'],
      ['너무 긴 주소', 'notion', 'a'.repeat(65)],
    ])('%s는 본문처럼 제목과 공유 정보도 없는 페이지로 처리한다', async (_state, slug1, slug2) => {
      await expect(comparePage.default(open('ko', slug1, slug2))).rejects.toMatchObject(notFoundError);
      await expect(comparePage.generateMetadata(open('ko', slug1, slug2))).rejects.toMatchObject(notFoundError);
    });

    it.each([
      [
        'ko',
        'notion',
        'obsidian',
        'Notion vs obsidian 비교 - 다른',
        '두 서비스를 나란히 비교해보세요: Notion, obsidian',
      ],
      [
        'ko',
        'obsidian',
        'notion',
        'obsidian vs Notion 비교 - 다른',
        '두 서비스를 나란히 비교해보세요: obsidian, Notion',
      ],
      [
        'en',
        'notion',
        'obsidian',
        'Notion vs obsidian Comparison - Darun',
        'Compare Notion and obsidian side-by-side on Darun.',
      ],
    ])(
      '%s 비교에서 한쪽만 등록되지 않으면(%s, %s) 등록된 서비스를 안내하는 화면의 제목을 유지한다',
      async (locale, slug1, slug2, title, description) => {
        await expect(comparePage.default(open(locale, slug1, slug2))).resolves.toBeTruthy();
        const metadata = await comparePage.generateMetadata(open(locale, slug1, slug2));
        expect(metadata).toMatchObject({ title, description, openGraph: { title, description } });
      }
    );
  });

  describe('대안 화면', () => {
    const readMetadata = async (locale: string, alternatives: string[] | Error, view?: string) => {
      const query = vi.fn(async ({ variables }: { variables: { migrationView: boolean } }) => {
        if (variables.migrationView) return { data: { productBySlug: { name: 'Notion (노션)' } } };
        if (alternatives instanceof Error) throw alternatives;
        const alternativeDetails = alternatives.map(name => ({ product: { id: name, name } }));
        return { data: { productBySlug: { name: 'Notion (노션)', alternativeDetails } } };
      });
      vi.mocked(getClient).mockReturnValue({ query } as unknown as ReturnType<typeof getClient>);
      const metadata = await alternativesPage.generateMetadata({
        params: Promise.resolve({ locale, slug: `notion-${crypto.randomUUID()}` }),
        searchParams: Promise.resolve({ view }),
      });
      for (const preview of [metadata.openGraph, metadata.twitter]) {
        expect(preview?.title).toBe(metadata.title);
        expect(preview?.description).toBe(metadata.description);
      }
      return metadata;
    };
    const failure = new CombinedGraphQLErrors({
      errors: [{ message: 'alternatives failed', path: ['productBySlug', 'alternativeDetails'] }],
    });

    it.each([
      ['ko', ['Craft', 'Obsidian', 'Coda', 'Evernote'], 'Notion (노션) 대안: Craft, Obsidian, Coda.'],
      ['ko', ['Craft'], 'Notion (노션) 대안: Craft.'],
      ['en', ['Craft', 'Obsidian', 'Coda', 'Evernote'], 'Notion (노션) alternatives: Craft, Obsidian, Coda.'],
      ['en', ['Craft'], 'Notion (노션) alternatives: Craft.'],
    ])('%s 공유 정보에 대안 %j의 앞쪽 이름이 화면 순서대로 나온다', async (locale, names, opening) => {
      const { title, description } = await readMetadata(locale, names);
      expect(title).toMatch(locale === 'ko' ? /^Notion \(노션\) 대안 - / : /^Notion \(노션\) Alternatives - /);
      expect(description?.startsWith(`${opening} `)).toBe(true);
      expect(description).not.toContain('Evernote');
    });

    it.each([
      ['대안 조회가 실패하면', failure, undefined],
      ['옮겨 갈 대안 화면이면', ['Craft'], 'migration'],
      ['대안이 없으면', [], undefined],
    ])('%s 이름 없는 설명을 쓴다', async (_state, alternatives, view) => {
      const ko = await readMetadata('ko', alternatives, view);
      expect(ko.title).toMatch(/^Notion \(노션\) 대안 - /);
      expect(ko.description).toMatch(/^Notion \(노션\) 대안을 찾아보세요\. /);
      const en = await readMetadata('en', alternatives, view);
      expect(en.description).toBe('Explore alternative and similar services to Notion (노션) on Darun.');
    });
  });

  it.each(['ko', 'en'] as const)('%s 기본 공유 이미지를 사이트가 직접 제공한다', locale => {
    const [{ url, width, height }] = defaultShareImages(locale);
    const { origin, pathname } = new URL(url);
    expect(origin).toBe('https://www.darun.io');
    const png = readFileSync(join(__dirname, '../public', pathname));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height]);
  });

  it.each([
    ['en', 'project management for remote design teams that work at night', ' Search Results - Darun'],
    [
      'ko',
      '원격으로 일하는 디자인 팀이 함께 쓰는 프로젝트 관리 도구를 찾고 있는데 추천하는 서비스가 있을까',
      ' 검색 결과 - 다른',
    ],
  ])('%s 검색어가 길어도 제목 끝의 사이트 이름을 남긴다', async (locale, query, suffix) => {
    const { title } = await searchProductPage.generateMetadata({
      params: Promise.resolve({ locale }),
      searchParams: Promise.resolve({ query }),
    });
    expect(title).toMatch(new RegExp(`^${query.slice(0, 20)}.*\\.\\.\\.${suffix}$`));
    expect(title).toHaveProperty(
      'length',
      expect.toSatisfy((length: number) => length <= 60)
    );
  });
});
