import { readListPosition, saveListReturn } from '@/utils/list-return';
// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BackToListLink } from './BackToListLink';

vi.mock('@darun/utils-router', () => ({
  Link: ({ onNavigate, href, children }: { onNavigate: () => void; href: string; children: ReactNode }) => (
    <a
      href={href}
      onClick={event => {
        event.preventDefault();
        onNavigate();
      }}
    >
      {children}
    </a>
  ),
}));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.history.replaceState(null, '', '/apps');
  saveListReturn('app-1', '/apps', { top: 300, loadedCount: 48 });
  window.history.pushState(null, '', '/apps/app-1');
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

async function clickBackToListAndOpen(href: string) {
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(<BackToListLink appId="app-1" />));
  await act(async () => container.querySelector('a')!.click());
  window.history.pushState(null, '', href);
  await act(async () => root.unmount());
}

it('「앱 목록으로」로 연 목록은 보던 자리를 이어받는다', async () => {
  await clickBackToListAndOpen('/apps');
  expect(readListPosition()).toMatchObject({ appId: 'app-1', top: 300, loadedCount: 48 });
});

it('「앱 목록으로」가 열리기 전에 다른 화면으로 가면, 나중에 새로 연 목록은 처음부터 보인다', async () => {
  await clickBackToListAndOpen('/new');
  window.history.pushState(null, '', '/apps');
  expect(readListPosition()).toBeNull();
});
