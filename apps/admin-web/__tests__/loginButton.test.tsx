// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { LoginButton } from '../features/auth/LoginButton';

type User = { id: string; email: string; isAdmin: boolean } | undefined;
const auth = vi.hoisted(() => ({
  user: undefined as User,
  signInWithGoogle: vi.fn(async () => 'uid'),
  setRedirectUrl: vi.fn(),
}));

vi.mock('@darun/provider-auth/client', () => ({
  useAuthState: () => ({ isLoading: false, isError: false, retry: vi.fn() }),
  useAuthService: () => ({
    onIdTokenChanged: (handler: (user: User) => void) => {
      handler(auth.user);
      return () => undefined;
    },
    signInWithGoogle: auth.signInWithGoogle,
    setRedirectUrl: auth.setRedirectUrl,
  }),
}));
vi.mock('@darun/utils-router', () => ({ useSearchParams: () => new URLSearchParams('redirect=/products') }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

afterEach(() => {
  cleanup();
  auth.user = undefined;
  vi.clearAllMocks();
});

it('shows the plain Google login when no account is signed in', () => {
  render(<LoginButton />);
  expect(screen.getByRole('button', { name: /Google로 로그인/ })).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('explains that a signed-in account lacks the admin role and offers another account', () => {
  auth.user = { id: 'u1', email: 'viewer@example.com', isAdmin: false };
  render(<LoginButton />);
  expect(screen.getByRole('alert').textContent).toContain('viewer@example.com 계정으로는 관리자 화면을 열 수 없어요');
  fireEvent.click(screen.getByRole('button', { name: /다른 Google 계정으로 로그인/ }));
  expect(auth.signInWithGoogle).toHaveBeenCalledWith({ selectAccount: true });
  expect(auth.setRedirectUrl).toHaveBeenCalledWith('/products');
});

it('keeps the plain login while an admin account is being redirected', () => {
  auth.user = { id: 'u2', email: 'admin@example.com', isAdmin: true };
  render(<LoginButton />);
  expect(screen.queryByRole('alert')).toBeNull();
});
