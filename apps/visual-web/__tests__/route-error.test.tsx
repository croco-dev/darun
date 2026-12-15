// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import RouteError from '../app/error';

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));
vi.mock('../features/layout/visualNavAvailability', () => ({ useEmptyVisualTabs: () => new Set() }));
vi.mock('@darun/utils-router', () => ({
  Link: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  usePathname: () => '/flows/broken',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
}));

afterEach(cleanup);

it('keeps the site navigation when a page fails and retries the failed segment', () => {
  const retry = vi.fn();
  render(<RouteError error={new Error('synthetic server failure')} retry={retry} />);

  expect(screen.getByRole('navigation', { name: 'Visual 탐색' })).toBeTruthy();
  expect(screen.getByRole('heading', { level: 1, name: '페이지를 불러오지 못했어요.' })).toBeTruthy();
  expect(screen.getByRole('link', { name: '홈으로' }).getAttribute('href')).toBe('/');

  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(retry).toHaveBeenCalledTimes(1);
});
