// @vitest-environment jsdom

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { RankedProductSection } from '../shells/RankedProductSection/RankedProductSection';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'ko',
}));
vi.mock('@darun/utils-router', () => ({
  Link: ({ children, href, scroll: _scroll, ...props }: React.ComponentProps<'a'> & { scroll?: boolean }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('../components/RankedProductList', () => ({ RankedProductList: () => <p>overall list</p> }));
vi.mock('../components/RecentlyVotedProductList', () => ({ RecentlyVotedProductList: () => <p>recent list</p> }));

it.each([
  [false, 'view.overall', 'overall list'],
  [true, 'view.recent', 'recent list'],
] as const)(
  'switches between the two ranking views with one segmented control (recent: %s)',
  (recent, current, list) => {
    const html = new DOMParser().parseFromString(
      renderToStaticMarkup(<RankedProductSection recent={recent} />),
      'text/html'
    );
    const views = html.querySelector('nav[aria-label="view.label"]')!;

    expect([...views.querySelectorAll('a')].map(link => [link.getAttribute('href'), link.textContent])).toEqual([
      ['/ko/ranking', 'view.overall'],
      ['/ko/ranking/recent', 'view.recent'],
    ]);
    expect(views.querySelector('[aria-current="page"]')?.textContent).toBe(current);
    // The page heading stays the same; only the list below changes.
    expect(html.querySelector('h1')?.textContent).toBe('section.title');
    expect(html.body.textContent).toContain(list);
  }
);
