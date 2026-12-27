// @vitest-environment jsdom
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { Header } from '../../../libs/shared/ui-layout/src/libs/Header';
import en from '../messages/en.json';
import ko from '../messages/ko.json';

const route = vi.hoisted(() => ({ pathname: '/ko/ranking' }));
vi.mock('@darun/utils-router', () => ({
  Link: ({ href, ...props }: ComponentProps<'a'>) => <a href={href} {...props} />,
  usePathname: () => route.pathname,
  useSearchParams: () => new URLSearchParams(),
  useNavigate: () => vi.fn(),
}));

it.each([
  ['ko', ko],
  ['en', en],
] as const)(
  'shows the ranking menu and the submit link in the %s header without a sign-in control',
  (locale, messages) => {
    const markup = renderToStaticMarkup(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <Header />
      </NextIntlClientProvider>
    );

    expect(markup).toContain(messages.Layout.header.ranking);
    expect(markup).toContain(messages.Layout.header.submit);
    expect(markup).not.toMatch(/로그인|Sign in|Log in/i);
  }
);

it('returns to the search field after its text is cleared', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <NextIntlClientProvider locale="ko" messages={ko}>
          <Header />
        </NextIntlClientProvider>
      )
    );
    const input = container.querySelector<HTMLInputElement>('input[type="search"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'figma');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const clear = container.querySelector<HTMLButtonElement>(`button[aria-label="${ko.Layout.header.clearSearch}"]`)!;
    clear.focus();
    await act(async () => clear.click());
    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it('leaves the header search out on pages that open with their own search field', () => {
  const render = (hideSearch: boolean) =>
    renderToStaticMarkup(
      <NextIntlClientProvider locale="ko" messages={ko}>
        <Header hideSearch={hideSearch} />
      </NextIntlClientProvider>
    );

  expect(render(false)).toContain('min-h-11');
  expect(render(true)).not.toContain('min-h-11');
  expect(render(true)).toContain(ko.Layout.header.ranking);
});

it.each([
  ['ko', ko, '다른 홈', '다른'],
  ['en', en, 'Darun home', 'Darun'],
] as const)(
  'shows the %s site name in the logo link and names it after the home page',
  (locale, messages, name, site) => {
    const markup = renderToStaticMarkup(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <Header />
      </NextIntlClientProvider>
    );
    const logoLink = new DOMParser().parseFromString(markup, 'text/html').querySelector('header a');

    expect(logoLink?.getAttribute('aria-label')).toBe(name);
    expect(logoLink?.querySelector('span')?.textContent).toBe(site);
    expect(logoLink?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  }
);

it.each([
  ['/ko/ranking', ko.Layout.header.ranking],
  ['/ko/search/product', ko.Layout.header.browse],
  ['/ko/categories/design', ko.Layout.header.browse],
  ['/ko/products/search-ads', undefined],
  ['/ko/magazines/category-guide', undefined],
  ['/ko/products/ranking-tool', undefined],
])('marks the menu of the section that %s belongs to', (pathname, current) => {
  route.pathname = pathname;
  const markup = renderToStaticMarkup(
    <NextIntlClientProvider locale="ko" messages={ko}>
      <Header />
    </NextIntlClientProvider>
  );
  const header = new DOMParser().parseFromString(markup, 'text/html');

  expect(header.querySelector('[aria-current="page"]')?.textContent).toBe(current);
});
