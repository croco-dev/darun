import { ProductAlternativePage } from '@darun/pages-shell';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import ko from '../messages/ko.json';

vi.mock('@darun/ui-layout', () => ({ Layout: ({ children }: { children: ReactNode }) => children }));
vi.mock('@darun/products-shell', () => ({ AlternativeProductSection: () => null }));
vi.mock('@darun/search-shell', () => ({}));
vi.mock('@darun/magazines-shell', () => ({}));

it('대안 화면의 경로에서 연 서비스는 대안 화면을 출처로 남긴다', () => {
  const markup = renderToStaticMarkup(
    <NextIntlClientProvider locale="ko" messages={ko}>
      <ProductAlternativePage params={{ slug: '한글 slug' }} productName="Notion" />
    </NextIntlClientProvider>
  );
  expect(markup).toMatch(
    new RegExp(`<a[^>]*href="/ko/products/${encodeURIComponent('한글 slug')}\\?from=related"[^>]*>Notion</a>`)
  );
});
