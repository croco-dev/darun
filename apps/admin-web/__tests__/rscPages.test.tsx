import { getClient } from '@darun/utils-apollo-client/server';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import LoginPage from '../app/auth/login/page';
import LogoutPage from '../app/auth/logout/page';
import CompanyDetailPage from '../app/companies/[id]/page';
import NewCompanyPage from '../app/companies/new/page';
import CompanyListPage from '../app/companies/page';
import LlmJobsPage from '../app/llm-jobs/page';
import MagazineCreatePage from '../app/magazines/create/page';
import MagazineEditPage from '../app/magazines/edit/page';
import HomePage from '../app/page';
import ProductDetailPage, { generateMetadata } from '../app/products/[slug]/page';
import NewProductScreenshotPage, {
  generateMetadata as generateScreenshotMetadata,
} from '../app/products/[slug]/screenshots/new/page';
import NewProductPage from '../app/products/new/page';
import ProductListPage from '../app/products/page';
import EditVisualGuidePage from '../app/visual-guides/[slug]/page';

vi.mock('../features/llm-jobs', () => ({
  LlmJobListSection: () => React.createElement('div', { 'data-testid': 'mock-llm-job-list-section' }),
}));

vi.mock('../features/auth/LoginSection', () => ({
  LoginSection: () => React.createElement('div', { 'data-testid': 'mock-login-section' }),
}));

vi.mock('../features/auth/LogoutSection', () => ({
  LogoutSection: () => React.createElement('div', { 'data-testid': 'mock-logout-section' }),
}));

vi.mock('@darun/utils-apollo-client/server', () => ({
  getClient: vi.fn(() => ({
    query: vi.fn().mockImplementation(({ variables }) => {
      if (variables?.id === 'company-1') {
        return Promise.resolve({
          data: { adminCompanyDetail: { company: { id: 'company-1', name: '테스트 운영사' } } },
        });
      }
      if (variables?.id === 'forbidden-company') {
        return Promise.reject(new Error('Access denied'));
      }
      if (variables?.id === 'nameless-company') {
        return Promise.resolve({ data: { adminCompanyDetail: { company: { id: 'nameless-company', name: '  ' } } } });
      }
      if (variables?.slug === 'named-magazine') {
        return Promise.resolve({ data: { tempMagazineBySlug: { id: 'm-1', title: '테스트 매거진' } } });
      }
      if (variables?.slug === 'named-guide') {
        return Promise.resolve({ data: { adminVisualGuide: { slug: 'named-guide', title: '테스트 자료집' } } });
      }
      if (variables?.slug === 'test-product') {
        return Promise.resolve({
          data: {
            tempProductBySlug: {
              id: 'p-1',
              name: '테스트 서비스',
              slug: 'test-product',
            },
          },
        });
      }
      if (variables?.slug === 'missing-product') {
        return Promise.resolve({ data: { tempProductBySlug: null } });
      }
      if (variables?.slug === 'unreadable-product') {
        return Promise.reject(new Error('Network down'));
      }
      return Promise.resolve({ data: { productsCount: 42 } });
    }),
  })),
}));

describe('Admin RSC Pages', () => {
  it('HomePage is an async Server Component rendering Dashboard with server count', async () => {
    const element = await HomePage();
    expect(React.isValidElement(element)).toBe(true);
    expect(element.props.title).toBe('대시보드');
  });

  it('ProductDetailPage is an async Server Component rendering product detail with backHref and generateMetadata', async () => {
    vi.mocked(getClient).mockClear();
    const meta = await generateMetadata({
      params: Promise.resolve({ slug: 'test-product' }),
    });
    expect(meta.title).toBe('테스트 서비스 | 다른 관리자');

    const element = await ProductDetailPage({
      params: Promise.resolve({ slug: 'test-product' }),
    });
    expect(React.isValidElement(element)).toBe(true);
    expect(element.props.title).toBe('테스트 서비스');
    expect(element.props.description).toBe('한 줄 소개가 없습니다. · test-product');
    expect(element.props.backHref).toBe('/products');
    // The detail query is admin-only, so the lookup must send the signed-in admin's token.
    expect(vi.mocked(getClient).mock.calls.every(([options]) => !options?.static)).toBe(true);
  });

  it('shows the not-found screen only when no service has the address, not when the lookup fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(ProductDetailPage({ params: Promise.resolve({ slug: 'missing-product' }) })).rejects.toThrow(
      'NEXT_HTTP_ERROR_FALLBACK;404'
    );

    const element = await ProductDetailPage({ params: Promise.resolve({ slug: 'unreadable-product' }) });
    expect(element.props.title).toBe('서비스 상세');
  });

  it('names the target service on a product sub page and in its document title', async () => {
    const params = Promise.resolve({ slug: 'test-product' });
    expect((await generateScreenshotMetadata({ params })).title).toBe('스크린샷 추가 · 테스트 서비스 | 다른 관리자');
    const element = await NewProductScreenshotPage({ params });
    expect(element.props.title).toBe('스크린샷 추가');
    expect(element.props.description).toBe('테스트 서비스 · test-product');
    expect(element.props.backHref).toBe('/products/test-product');
  });

  it('NewProductPage renders PageShell with backHref=/products without client hooks', () => {
    const element = NewProductPage();
    expect(React.isValidElement(element)).toBe(true);
    expect(element.props.title).toBe('새로운 서비스');
    expect(element.props.backHref).toBe('/products');
    expect(element.props.rightSide.props).toMatchObject({
      href: '/products/new/research',
      target: '_blank',
      rel: 'noopener',
    });
  });

  it('NewCompanyPage renders PageShell with backHref=/companies without client hooks', () => {
    const element = NewCompanyPage();
    expect(React.isValidElement(element)).toBe(true);
    expect(element.props.title).toBe('회사 추가');
    expect(element.props.backHref).toBe('/companies');
  });

  it('CompanyListPage renders PageShell with title and Suspense boundary', () => {
    const element = CompanyListPage();
    expect(React.isValidElement(element)).toBe(true);
    expect(element.props.title).toBe('회사');
  });

  it('ProductListPage renders PageShell with title and Suspense boundary', () => {
    const element = ProductListPage();
    expect(React.isValidElement(element)).toBe(true);
    expect(element.props.title).toBe('서비스 목록');
  });

  it('LoginPage renders login shell with Suspense boundary without client errors', () => {
    const element = LoginPage();
    expect(React.isValidElement(element)).toBe(true);
  });

  it('LogoutPage renders logout confirmation shell without client errors', () => {
    const element = LogoutPage();
    expect(React.isValidElement(element)).toBe(true);
  });

  it.each([
    ['회사', () => CompanyDetailPage({ params: Promise.resolve({ id: 'company-1' }) }), '테스트 운영사', '회사 상세'],
    [
      '매거진',
      () => MagazineEditPage({ searchParams: Promise.resolve({ slug: 'named-magazine' }) }),
      '테스트 매거진',
      '매거진 수정',
    ],
    [
      '화면 자료집',
      () => EditVisualGuidePage({ params: Promise.resolve({ slug: 'named-guide' }) }),
      '테스트 자료집',
      '화면 자료집 수정',
    ],
  ])('%s 상세 머리말은 관리자 토큰으로 읽은 대상 이름을 제목으로 쓴다', async (_, render, title, description) => {
    vi.mocked(getClient).mockClear();
    const element = await render();
    expect(element.props.title).toBe(title);
    expect(element.props.description).toBe(description);
    expect(vi.mocked(getClient).mock.calls.length).toBeGreaterThan(0);
    expect(vi.mocked(getClient).mock.calls.every(([options]) => !options?.static)).toBe(true);
  });

  it('이름 조회가 실패하면 상세 화면을 막지 않고 일반 제목으로 돌아간다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const element = await CompanyDetailPage({ params: Promise.resolve({ id: 'forbidden-company' }) });
    expect(element.props.title).toBe('회사 상세');
    expect(element.props.children.props.id).toBe('forbidden-company');
  });

  it('이름이 비어 있는 회사는 일반 제목으로 돌아간다', async () => {
    const element = await CompanyDetailPage({ params: Promise.resolve({ id: 'nameless-company' }) });
    expect(element.props.title).toBe('회사 상세');
    expect(element.props.description).toBeUndefined();
  });

  it('opens the magazine editor for the awaited query slug', async () => {
    const element = await MagazineEditPage({ searchParams: Promise.resolve({ slug: 'saved-draft' }) });
    expect(element.props.backHref).toBe('/magazines');
    expect(element.props.title).toBe('매거진 수정');
    expect(element.props.children.props.slug).toBe('saved-draft');
    expect(element.props.children.key).toBe('saved-draft');
  });

  it('MagazineCreatePage renders PageShell with backHref=/magazines without client hooks', () => {
    const element = MagazineCreatePage();
    expect(React.isValidElement(element)).toBe(true);
    expect(element.props.title).toBe('새 매거진 작성');
    expect(element.props.backHref).toBe('/magazines');
  });

  it('LlmJobsPage renders PageShell with title LLM 작업', () => {
    const element = LlmJobsPage();
    expect(React.isValidElement(element)).toBe(true);
    expect(element.props.title).toBe('LLM 작업');
    expect(element.props.backHref).toBeUndefined();
  });
});
