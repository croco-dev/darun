// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { VisualLayout, getRetainedNavHref } from '../app/VisualLayout';

let pathname = '/flows/flow-1';
const push = vi.fn();

vi.mock('@darun/utils-router', () => ({
  Link: ({
    href,
    children,
    prefetch: _prefetch,
    ...props
  }: {
    href: string;
    children: ReactNode;
    prefetch?: boolean;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push }),
}));

afterEach(() => {
  cleanup();
  push.mockReset();
  pathname = '/flows/flow-1';
});

it('lists the account saves page in the main navigation without carrying explorer filters', () => {
  render(<VisualLayout>본문</VisualLayout>);
  const saves = screen.getByRole('link', { name: '저장함' });
  expect(saves.getAttribute('href')).toBe('/saves');
  expect(getRetainedNavHref('/saves', '/', new URLSearchParams('q=결제&platform=IOS'))).toBe('/saves');
  expect(screen.queryByRole('link', { name: '계정에 저장한 화면' })).toBeNull();
});

it('keeps the mobile header to one row and opens the search only on request', () => {
  render(<VisualLayout>본문</VisualLayout>);
  const toggle = screen.getByRole('button', { name: '플로우 검색' });
  const form = document.getElementById('visual-header-search-form')!;
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(form.className).toContain('hidden');

  fireEvent.click(toggle);
  expect(screen.getByRole('button', { name: '검색 닫기' }).getAttribute('aria-expanded')).toBe('true');
  expect(form.className).not.toMatch(/(^|\s)hidden(\s|$)/);
  expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: '플로우 검색' }));

  fireEvent.keyDown(form, { key: 'Escape' });
  expect(form.className).toContain('hidden');
  expect(document.activeElement).toBe(screen.getByRole('button', { name: '플로우 검색' }));
});

it('opens and focuses the collapsed search with the keyboard shortcut', () => {
  render(<VisualLayout>본문</VisualLayout>);
  act(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }));
  });
  expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: '플로우 검색' }));

  const input = screen.getByRole('searchbox', { name: '플로우 검색' }) as HTMLInputElement;
  input.value = '결제';
  fireEvent.submit(input.form!);
  expect(push).toHaveBeenCalledWith('/flows?q=%EA%B2%B0%EC%A0%9C');
});
