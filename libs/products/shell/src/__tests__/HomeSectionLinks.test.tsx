// @vitest-environment jsdom

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { RecentProductSection } from '../shells/RecentProductSection/RecentProductSection';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'ko',
}));
vi.mock('@darun/utils-router', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('../components', () => ({ RecentProductList: () => <p>recent list</p> }));

it('names the section in the link so each home "전체 보기" says where it goes', () => {
  const html = new DOMParser().parseFromString(renderToStaticMarkup(<RecentProductSection />), 'text/html');
  const link = html.querySelector('a[href="/ko/recent"]')!;

  // The visible text stays short; the hidden section title makes the accessible name unique.
  expect(link.textContent).toBe('home.recent.title home.recent.more');
  expect(link.querySelector('.sr-only')?.textContent).toBe('home.recent.title ');
});
