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
import * as fileFormatsPage from '../app/[locale]/file-formats/page';
import * as goalPage from '../app/[locale]/goals/[goal]/page';
import * as magazinesPage from '../app/[locale]/magazines/page';
import * as alternativesPage from '../app/[locale]/products/[slug]/alternatives/page';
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
  ['file-formats', fileFormatsPage],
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
            productBySlug: { name, alternativeDetails: [{}] },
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
