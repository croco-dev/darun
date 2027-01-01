// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LoginButton } from '../features/auth/LoginButton';
import { AppShell } from '../layouts/AppShell';

type User = { id: string; email: string; isAdmin: boolean } | undefined;
const auth = vi.hoisted(() => ({
  user: undefined as User,
  signInWithGoogle: vi.fn(async () => 'uid'),
  setRedirectUrl: vi.fn(),
  clearRedirectUrl: vi.fn(),
  emit: undefined as ((user: User) => void) | undefined,
}));
const route = vi.hoisted(() => ({ search: '', pathname: '/auth/login', navigate: vi.fn() }));

vi.mock('@darun/provider-auth/client', () => {
  const service = {
    onIdTokenChanged: (handler: (user: User) => void) => {
      auth.emit = handler;
      handler(auth.user);
      return () => undefined;
    },
    signInWithGoogle: auth.signInWithGoogle,
    setRedirectUrl: auth.setRedirectUrl,
    clearRedirectUrl: auth.clearRedirectUrl,
  };
  return {
    useAuthState: () => ({ isLoading: false, isError: false, retry: vi.fn() }),
    useAuthService: () => service,
  };
});
vi.mock('@darun/utils-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
  useSearchParams: () => new URLSearchParams(route.search),
  usePathname: () => route.pathname,
  useNavigate: () => route.navigate,
}));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

beforeEach(() => {
  sessionStorage.clear();
  route.pathname = '/auth/login';
  openLogin('/products');
});
afterEach(() => {
  cleanup();
  auth.user = undefined;
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const admin = { id: 'u2', email: 'admin@example.com', isAdmin: true };
const openLogin = (redirect: string) => {
  route.search = new URLSearchParams({ redirect }).toString();
};
const openAdminPage = () => {
  route.pathname = '/products/sample';
  render(<AppShell>서비스 상세</AppShell>);
  cleanup();
  route.pathname = '/auth/login';
};

it('shows the plain Google login when no account is signed in', () => {
  render(<LoginButton />);
  expect(screen.getByRole('button', { name: /Google로 로그인/ })).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(route.navigate).not.toHaveBeenCalled();
});

it('explains that a signed-in account lacks the admin role and offers another account', () => {
  auth.user = { id: 'u1', email: 'viewer@example.com', isAdmin: false };
  render(<LoginButton />);
  expect(screen.getByRole('alert').textContent).toContain('viewer@example.com 계정으로는 관리자 화면을 열 수 없어요');
  fireEvent.click(screen.getByRole('button', { name: /다른 Google 계정으로 로그인/ }));
  expect(auth.signInWithGoogle).toHaveBeenCalledWith({ selectAccount: true });
  expect(auth.setRedirectUrl).toHaveBeenCalledWith('/products');
  expect(route.navigate).not.toHaveBeenCalled();
});

it('keeps the plain login while an admin account is being redirected', () => {
  auth.user = { id: 'u2', email: 'admin@example.com', isAdmin: true };
  render(<LoginButton />);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('이미 로그인한 관리자는 버튼을 누르지 않아도 열려던 화면으로 한 번 이동한다', () => {
  auth.user = admin;
  openLogin('/products/sample?tab=links');
  render(<LoginButton />);
  expect(route.navigate).toHaveBeenCalledExactlyOnceWith('/products/sample?tab=links', { replace: true });

  auth.emit?.(admin);
  expect(route.navigate).toHaveBeenCalledOnce();
});

it('로그인 화면으로 되돌아오면 다시 이동하지 않고, 버튼으로 로그인할 수 있다', () => {
  auth.user = admin;
  render(<LoginButton />);
  cleanup();
  render(<LoginButton />);
  expect(route.navigate).toHaveBeenCalledOnce();

  fireEvent.click(screen.getByRole('button', { name: /Google로 로그인/ }));
  expect(auth.setRedirectUrl).toHaveBeenCalledWith('/products');
  auth.emit?.(admin);
  expect(route.navigate).toHaveBeenCalledOnce();
});

it('관리자 화면이 열린 뒤 같은 탭에서 다른 링크를 열면 다시 바로 이동한다', () => {
  auth.user = admin;
  render(<LoginButton />);
  cleanup();
  openAdminPage();

  openLogin('/companies');
  render(<LoginButton />);
  expect(route.navigate).toHaveBeenCalledTimes(2);
  expect(route.navigate).toHaveBeenLastCalledWith('/companies', { replace: true });
});

it('버튼으로 로그인하는 동안에는 저장된 주소로 가는 이동과 겹치지 않는다', () => {
  render(<LoginButton />);
  fireEvent.click(screen.getByRole('button', { name: /Google로 로그인/ }));
  auth.emit?.(admin);
  expect(route.navigate).not.toHaveBeenCalled();
});

it.each([
  'https://evil.example/products',
  '//evil.example/products',
  '/\\evil.example/products',
  '/\t/evil.example/products',
  '//',
  '/products/..//evil.example',
  '/auth/login',
  '',
])('관리자 안의 화면이 아닌 주소(%j)로는 이동하지 않는다', redirect => {
  auth.user = admin;
  openLogin(redirect);
  render(<LoginButton />);
  expect(route.navigate).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: /Google로 로그인/ }));
  expect(auth.setRedirectUrl).toHaveBeenCalledWith('/');
});

it('이동한 사실을 남길 수 없는 브라우저에서는 바로 이동하지 않는다', () => {
  auth.user = admin;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError');
  });
  render(<LoginButton />);
  expect(route.navigate).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: /Google로 로그인/ })).toBeTruthy();
});
