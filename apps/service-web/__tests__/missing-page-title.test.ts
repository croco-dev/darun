import { expect, it, vi } from 'vitest';
import { generateMetadata } from '../app/[locale]/[...missing]/page';
import { buildRootLayoutMetadata } from '../lib/seo/metadata';

const { getLocale } = vi.hoisted(() => ({ getLocale: vi.fn() }));
vi.mock('next-intl/server', () => ({ getLocale, getTranslations: vi.fn() }));
vi.mock('next-intl/navigation', () => ({ createNavigation: () => ({ Link: 'a' }) }));
vi.mock('@darun/ui-layout', () => ({ Layout: 'div' }));

it.each([
  ['ko', '페이지를 찾을 수 없습니다 - 다른'],
  ['en', 'Page Not Found - Darun'],
])('%s 화면에서 없는 주소를 열면 탭 제목이 「%s」이다', async (locale, title) => {
  getLocale.mockResolvedValue(locale);
  expect(await generateMetadata()).toMatchObject({ title });
});

it.each(['ko', 'en'] as const)(
  '%s 화면에서 없는 주소를 공유하면 홈의 설명과 공유 정보가 나오지 않는다',
  async locale => {
    getLocale.mockResolvedValue(locale);
    const { metadataBase: _base, title: _title, ...homeSharing } = buildRootLayoutMetadata(locale);
    // A field left out keeps the value of the layout, so each one has to be cleared.
    const cleared = Object.fromEntries(Object.keys(homeSharing).map(field => [field, null]));
    expect(Object.keys(cleared).sort()).toEqual(['description', 'openGraph', 'twitter']);
    expect(await generateMetadata()).toMatchObject(cleared);
  }
);
