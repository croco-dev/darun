import type { Metadata } from 'next';
import { createTranslator } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import * as aboutPage from '../app/[locale]/about/page';
import * as actionsPage from '../app/[locale]/actions/page';
import * as categoriesPage from '../app/[locale]/categories/page';
import * as featureDiscoveryPage from '../app/[locale]/feature-discovery/page';
import * as fileFormatsPage from '../app/[locale]/file-formats/page';
import * as goalPage from '../app/[locale]/goals/[goal]/page';
import * as magazinesPage from '../app/[locale]/magazines/page';
import * as rankingPage from '../app/[locale]/ranking/page';
import * as rankingRecentPage from '../app/[locale]/ranking/recent/page';
import * as recentPage from '../app/[locale]/recent/page';
import * as recentReleasesPage from '../app/[locale]/recent/releases/page';
import * as searchProductPage from '../app/[locale]/search/product/page';
import * as workExamplesPage from '../app/[locale]/work-examples/page';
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
});
