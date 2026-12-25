import { expect, it, vi } from 'vitest';
import { generateMetadata } from '../app/[locale]/[...missing]/page';

const { getLocale } = vi.hoisted(() => ({ getLocale: vi.fn() }));
vi.mock('next-intl/server', () => ({ getLocale, getTranslations: vi.fn() }));
vi.mock('next-intl/navigation', () => ({ createNavigation: () => ({ Link: 'a' }) }));
vi.mock('@darun/ui-layout', () => ({ Layout: 'div' }));

it.each([
  ['ko', '페이지를 찾을 수 없습니다 - 다른'],
  ['en', 'Page Not Found - Darun'],
])('%s 화면에서 없는 주소를 열면 탭 제목이 「%s」이다', async (locale, title) => {
  getLocale.mockResolvedValue(locale);
  expect(await generateMetadata()).toEqual({ title });
});
