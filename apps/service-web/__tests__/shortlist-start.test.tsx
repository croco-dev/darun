// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
import ShortlistPage from '../app/shortlist/[locale]/page';
import en from '../messages/en.json';
import ko from '../messages/ko.json';

const messages = { ko, en };
const products: Record<string, { id: string; slug: string; name: string; summary: null; logoUrl: null }> = {
  figma: { id: '1', slug: 'figma', name: 'Figma', summary: null, logoUrl: null },
  'figma-previous-address': { id: '1', slug: 'figma', name: 'Figma', summary: null, logoUrl: null },
  sketch: { id: '2', slug: 'sketch', name: 'Sketch', summary: null, logoUrl: null },
};

vi.mock('../app/getServerClient', () => ({
  getClient: () => ({
    query: async ({ variables }: { variables: { first: string; second: string } }) => ({
      data: { first: products[variables.first] ?? null, second: products[variables.second] ?? null },
    }),
  }),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale, namespace }: { locale: 'ko' | 'en'; namespace: 'Shortlist' }) =>
    createTranslator({ locale, messages: locale === 'ko' ? ko : en, namespace }),
}));

afterEach(() => {
  cleanup();
  window.location.hash = '';
});

async function openStart(locale: 'ko' | 'en', first: string, second: string) {
  const page = await ShortlistPage({
    params: Promise.resolve({ locale }),
    searchParams: Promise.resolve({ first, second }),
  });
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'ko' ? ko : en}>
      {page}
    </NextIntlClientProvider>
  );
}

it.each([
  ['ko', 'figma', 'figma', 'Figma 대안 보기'],
  ['en', 'figma', 'figma-previous-address', 'See Figma alternatives'],
] as const)('%s 화면에서 %s와 %s로 시작하면 만들기 대신 대안을 고르게 한다', async (locale, first, second, action) => {
  await openStart(locale, first, second);

  expect((await screen.findByRole('link', { name: action })).getAttribute('href')).toBe(
    `/${locale}/products/figma/alternatives`
  );
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.getByRole('link', { name: messages[locale].Shortlist.backHome }).getAttribute('href')).toBe(
    `/${locale}`
  );
});

it('서로 다른 두 서비스는 고른 순서대로 목록을 만들 수 있다', async () => {
  await openStart('ko', 'sketch', 'figma');

  expect(await screen.findByRole('button', { name: ko.Shortlist.create })).toBeTruthy();
  expect(screen.getAllByRole('listitem').map(item => item.textContent)).toEqual(['Sketch', 'Figma']);
  expect(screen.getByRole('link', { name: ko.Shortlist.backToCompare }).getAttribute('href')).toBe(
    '/ko/compare/sketch/figma'
  );
});

it('등록되지 않은 서비스가 있으면 만들기 버튼을 보여 주지 않는다', async () => {
  await openStart('ko', 'figma', 'unknown');

  expect((await screen.findByRole('alert')).textContent).toBe(ko.Shortlist.startInvalid);
  expect(screen.queryByRole('button')).toBeNull();
});
