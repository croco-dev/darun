import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductCard } from '../components/ProductCard/ProductCard';
import { ProductRow } from '../components/ProductRowList/ProductRowList';
import { ProductItem } from '../uis/ProductItem/ProductItem';

vi.mock('@darun/utils-router', () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

afterEach(cleanup);

const logoAlt = { ko: '{name} 서비스 로고', en: '{name} service logo' };

const show = (node: ReactNode, locale: 'ko' | 'en' = 'ko') =>
  render(
    <NextIntlClientProvider
      locale={locale}
      messages={{ ProductDetail: { productItem: { logoAlt: logoAlt[locale] } } }}
      timeZone="Asia/Seoul"
    >
      {node}
    </NextIntlClientProvider>
  );

const externalLogo = 'https://linear.app/logo.png';
const linear = (logoUrl: string | null) => ({
  id: 'linear',
  slug: 'linear',
  name: 'Linear',
  summary: 'Plan product work',
  logoUrl,
  tags: [],
});

describe('공개 상품 로고', () => {
  it('외부 로고를 표시하고, 불러오지 못하면 이름 첫 글자로 대신한다', () => {
    const { container } = show(<ProductItem name="Linear" logoUrl={externalLogo} />);
    const image = container.querySelector('img');
    expect(image?.getAttribute('src')).toBe(externalLogo);
    expect(image?.getAttribute('srcset')).toBeNull();

    act(() => void fireEvent.error(image!));

    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('[data-logo-fallback]')?.textContent).toBe('L');
  });

  it.each(['ko', 'en'] as const)('%s 카드 링크와 목록 행은 로고와 상관없이 서비스 이름을 한 번만 읽는다', locale => {
    for (const logoUrl of [externalLogo, null]) {
      const { container, unmount } = show(
        <>
          <ProductCard product={linear(logoUrl)} href="/products/linear" source="search" />
          <ol>
            <ProductRow product={linear(logoUrl)} href="/products/linear" />
          </ol>
        </>,
        locale
      );
      const expectNameOnce = () => {
        expect(screen.getAllByRole('link', { name: 'Linear Plan product work' })).toHaveLength(2);
        expect(screen.queryAllByRole('img')).toEqual([]);
      };
      expectNameOnce();
      act(() => container.querySelectorAll('img').forEach(image => void fireEvent.error(image)));
      expect(container.querySelectorAll('[data-logo-fallback]')).toHaveLength(2);
      expectNameOnce();
      unmount();
    }
  });

  it('서비스 상세의 큰 로고는 대체 문구를 유지한다', () => {
    show(<ProductItem name="Linear" logoUrl={externalLogo} isHero nameAs="h1" />);

    expect(screen.getByRole('img', { name: 'Linear 서비스 로고' })).toBeTruthy();
  });
});
