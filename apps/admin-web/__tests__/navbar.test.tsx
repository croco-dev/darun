// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../layouts/AppShell/AppShell';
import { isNavItemActive, Navbar } from '../layouts/Navbar/Navbar';

const mockUsePathname = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => mockUsePathname(),
}));

vi.mock('@darun/utils-router', () => ({
  Link: ({ children, onNavigate, ...props }: React.ComponentProps<'a'> & { onNavigate?: () => void }) => (
    <a
      {...props}
      onClick={event => {
        event.preventDefault();
        onNavigate?.();
      }}
    >
      {children}
    </a>
  ),
  usePathname: () => mockUsePathname(),
}));

vi.mock('@darun/ui-admin', () => ({
  Logo: () => <div data-testid="logo" />,
}));

vi.mock('../features/auth/LogoutButton', () => ({
  LogoutButton: () => <button type="button">로그아웃</button>,
}));

describe('isNavItemActive', () => {
  it('pathname이 null이거나 undefined일 때 안전하게 false를 반환한다', () => {
    expect(isNavItemActive(null, '/')).toBe(false);
    expect(isNavItemActive(null, '/products')).toBe(false);
    expect(isNavItemActive(undefined, '/products')).toBe(false);
  });

  it('대시보드(/)는 pathname이 정확히 /일 때만 활성화된다', () => {
    expect(isNavItemActive('/', '/')).toBe(true);
    expect(isNavItemActive('/products', '/')).toBe(false);
    expect(isNavItemActive('/companies', '/')).toBe(false);
  });

  it('동일 경로이거나 하위 경로일 때 활성화된다', () => {
    expect(isNavItemActive('/products', '/products')).toBe(true);
    expect(isNavItemActive('/products/new', '/products')).toBe(true);
    expect(isNavItemActive('/products/some-slug/features/new', '/products')).toBe(true);
    expect(isNavItemActive('/settings/llm', '/settings/llm')).toBe(true);
  });

  it('슬래시 구분자가 없는 유사 접두어 경로는 오탐지하지 않는다', () => {
    expect(isNavItemActive('/products-archive', '/products')).toBe(false);
    expect(isNavItemActive('/companies-archive', '/companies')).toBe(false);
  });
});

describe('Navbar Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('pathname이 null이어도 크래시 없이 안전하게 렌더링된다', () => {
    mockUsePathname.mockReturnValue(null);

    expect(() => render(<Navbar />)).not.toThrow();
    expect(screen.getByRole('navigation', { name: '관리자 사이드 메뉴' })).toBeDefined();
  });

  it('관리자 메뉴에서 각 화면으로 이동할 수 있다', () => {
    mockUsePathname.mockReturnValue('/');
    render(<Navbar />);

    for (const [label, href] of [
      ['검토 목록', '/product-reviews'],
      ['카테고리', '/categories'],
      ['검색 결과 0건', '/search-candidates'],
      ['검색 동의어', '/settings/search-synonyms'],
      ['태그 사전', '/settings/product-tags'],
    ]) {
      expect(screen.getByRole('link', { name: label }).getAttribute('href')).toBe(href);
    }
    expect(screen.getByText('대시보드')).toBeDefined();
    expect(screen.getByText('서비스')).toBeDefined();
    expect(screen.getByText('회사')).toBeDefined();
    expect(screen.getByText('매거진')).toBeDefined();
    expect(screen.getByRole('link', { name: '화면 자료집' }).getAttribute('href')).toBe('/visual-guides');
    expect(screen.getByText('LLM 작업')).toBeDefined();
    expect(screen.getByText('LLM 설정')).toBeDefined();
  });

  it('홈 목적별 자료를 콘텐츠 메뉴에 표시하고 현재 위치로 알린다', () => {
    mockUsePathname.mockReturnValue('/home-goals');
    render(<Navbar />);

    const contentMenu = screen.getByText('콘텐츠').parentElement!;
    const link = within(contentMenu).getByRole('link', { name: '홈 목적별 자료' });
    expect(link.getAttribute('href')).toBe('/home-goals');
    expect(link.getAttribute('aria-current')).toBe('page');
  });

  it('루트 경로(/)일 때 대시보드 메뉴에 aria-current="page"가 설정된다', () => {
    mockUsePathname.mockReturnValue('/');
    render(<Navbar />);

    const dashboardLink = screen.getByText('대시보드').closest('a');
    expect(dashboardLink?.getAttribute('aria-current')).toBe('page');

    const productsLink = screen.getByText('서비스').closest('a');
    expect(productsLink?.getAttribute('aria-current')).toBeNull();
  });

  it('설정 하위 화면은 해당 설정 메뉴만 현재 위치로 표시한다', () => {
    mockUsePathname.mockReturnValue('/settings/product-tags');
    render(<Navbar />);

    const current = screen.getAllByRole('link').filter(link => link.getAttribute('aria-current') === 'page');
    expect(current.map(link => link.textContent)).toEqual(['태그 사전']);
  });

  it('하위 경로(/products/new)일 때 서비스 메뉴에 aria-current="page"가 설정된다', () => {
    mockUsePathname.mockReturnValue('/products/new');
    render(<Navbar />);

    const dashboardLink = screen.getByText('대시보드').closest('a');
    expect(dashboardLink?.getAttribute('aria-current')).toBeNull();

    const productsLink = screen.getByText('서비스').closest('a');
    expect(productsLink?.getAttribute('aria-current')).toBe('page');
  });
});

describe('AppShell 메뉴', () => {
  afterEach(cleanup);

  it('Escape로 닫으면 메뉴 버튼에, 링크를 선택하면 본문에 초점을 둔다', () => {
    mockUsePathname.mockReturnValue('/companies/new');
    render(<AppShell>기업 등록 폼</AppShell>);

    const toggle = screen.getByRole('button', { name: '메뉴' });
    const menu = screen.getByRole('navigation', { name: '관리자 사이드 메뉴' });
    const destination = screen.getByRole('link', { name: '회사' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(menu.id);

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    destination.focus();
    fireEvent.keyDown(destination, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);

    fireEvent.click(toggle);
    fireEvent.click(destination);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });

  it('인증 페이지에서는 메뉴를 숨기고 관리자 페이지 복귀 시 닫힌 상태로 시작한다', () => {
    mockUsePathname.mockReturnValue('/companies/new');
    const { rerender } = render(<AppShell>기업 등록 폼</AppShell>);
    fireEvent.click(screen.getByRole('button', { name: '메뉴' }));

    mockUsePathname.mockReturnValue('/auth/login');
    rerender(<AppShell>로그인 폼</AppShell>);
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('button', { name: '메뉴' })).toBeNull();
    expect(screen.getByText('로그인 폼')).toBeDefined();

    mockUsePathname.mockReturnValue('/companies/new');
    rerender(<AppShell>기업 등록 폼</AppShell>);
    expect(screen.getByRole('button', { name: '메뉴' }).getAttribute('aria-expanded')).toBe('false');
  });
});
