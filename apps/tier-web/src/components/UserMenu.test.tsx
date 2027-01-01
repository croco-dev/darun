// @vitest-environment jsdom
import type { User } from '@supabase/supabase-js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countUnsavedMemos, discardUnsavedDrafts, setMemoDirty } from './admin/unsaved-memos';
import { UserMenu } from './UserMenu';

const { logout } = vi.hoisted(() => ({ logout: vi.fn() }));
vi.mock('@/app/login/actions', () => ({ logout }));
vi.mock('next/navigation', () => ({ usePathname: () => '/apps' }));

const user = { id: 'reader', email: 'reader@example.invalid' } as User;
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetAllMocks();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function trigger() {
  return container.querySelector<HTMLElement>('summary')!;
}

function menu() {
  return container.querySelector('details')!;
}

function button(label: string) {
  return [...container.querySelectorAll<HTMLButtonElement>('button')].find(element => element.textContent === label)!;
}

async function openMenu() {
  await act(async () => trigger().click());
}

async function selectLogout() {
  await openMenu();
  expect(menu().open).toBe(true);
  const item = button('로그아웃');
  expect(item).toBeDefined();
  await act(async () => {
    item.click();
    item.click();
  });
}

it('shows no sign-in or sign-up entry to a visitor who is not signed in', async () => {
  await act(async () => root.render(<UserMenu user={null} isAdmin={false} />));
  expect(container.innerHTML).toBe('');
  expect(logout).not.toHaveBeenCalled();
});

it('keeps settings, the admin page and logout for a signed-in administrator', async () => {
  await act(async () => root.render(<UserMenu user={user} isAdmin />));
  await openMenu();
  expect([...container.querySelectorAll('a')].map(link => link.getAttribute('href'))).toEqual(['/settings', '/admin']);
  expect(button('로그아웃')).toBeDefined();
});

describe('account menu logout recovery', () => {
  it.each(['result', 'rejection'])(
    'shows a persistent closed-menu error after %s and guards a delayed retry',
    async failure => {
      if (failure === 'result') logout.mockResolvedValueOnce({ error: '로그아웃하지 못했습니다.' });
      else logout.mockRejectedValueOnce(new Error('private transport failure'));
      await act(async () => root.render(<UserMenu user={user} isAdmin={false} />));
      await selectLogout();

      expect(logout).toHaveBeenCalledTimes(1);
      expect(menu().open).toBe(false);
      const alert = container.querySelector<HTMLElement>('[role="alert"]')!;
      expect(alert.textContent).toContain('로그아웃하지 못했습니다.');
      expect(alert.textContent).not.toContain('private');
      expect(trigger().getAttribute('aria-disabled')).toBeNull();

      let finish!: (_result: { error: string }) => void;
      logout.mockReturnValueOnce(new Promise(resolve => (finish = resolve)));
      const retry = button('로그아웃 다시 시도');
      await act(async () => {
        retry.click();
        retry.click();
      });
      expect(logout).toHaveBeenCalledTimes(2);
      expect(trigger().getAttribute('aria-disabled')).toBe('true');
      expect(container.querySelector('output')?.textContent).toBe('로그아웃 중…');
      expect(container.querySelector('[role="alert"]')).toBeNull();
      await act(async () => finish({ error: '다시 시도해 주세요.' }));
      expect(trigger().getAttribute('aria-disabled')).toBeNull();
      expect(container.querySelector('[role="alert"]')?.textContent).toContain('다시 시도해 주세요.');

      logout.mockResolvedValueOnce({});
      await act(async () => button('로그아웃 다시 시도').click());
      expect(logout).toHaveBeenCalledTimes(3);
      expect(container.querySelector('[role="alert"]')).toBeNull();
    }
  );

  it('blocks repeated menu selections during the first delayed request', async () => {
    let finish!: (_result: { error: string }) => void;
    logout.mockReturnValue(new Promise(resolve => (finish = resolve)));
    await act(async () => root.render(<UserMenu user={user} isAdmin />));
    await selectLogout();
    expect(logout).toHaveBeenCalledTimes(1);
    expect(trigger().getAttribute('aria-disabled')).toBe('true');
    await act(async () => trigger().click());
    expect(menu().open).toBe(false);
    await act(async () => button('로그아웃').click());
    expect(logout).toHaveBeenCalledTimes(1);
    await act(async () => finish({ error: '로그아웃하지 못했습니다.' }));
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('lets the logout error be dismissed', async () => {
    logout.mockResolvedValueOnce({ error: '로그아웃하지 못했습니다.' });
    await act(async () => root.render(<UserMenu user={user} isAdmin={false} />));
    await selectLogout();
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="오류 닫기"]')!.click());
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('closes on Escape and returns focus to the trigger, and closes on an outside press', async () => {
    await act(async () => root.render(<UserMenu user={user} isAdmin />));
    await openMenu();
    expect(menu().open).toBe(true);
    expect(container.querySelector('a[href="/admin"]')).not.toBeNull();
    const settings = container.querySelector<HTMLAnchorElement>('a[href="/settings"]')!;
    settings.focus();
    await act(async () => {
      settings.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(menu().open).toBe(false);
    expect(document.activeElement).toBe(trigger());

    await openMenu();
    expect(menu().open).toBe(true);
    await act(async () => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    expect(menu().open).toBe(false);
  });
});

it('does not report a failure when logging out redirects to sign-in', async () => {
  logout.mockRejectedValueOnce(
    Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/auth/signin;307;' })
  );
  await act(async () => root.render(<UserMenu user={user} isAdmin={false} />));
  await selectLogout();

  expect(logout).toHaveBeenCalledTimes(1);
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

describe('logging out with an unsaved memo', () => {
  const confirm = vi.fn<(message: string) => boolean>();

  beforeEach(async () => {
    confirm.mockReset();
    vi.stubGlobal('confirm', confirm);
    setMemoDirty('app', true);
    await act(async () => root.render(<UserMenu user={user} isAdmin />));
  });
  afterEach(() => discardUnsavedDrafts());

  it('asks first and stays signed in when the admin declines', async () => {
    confirm.mockReturnValue(false);
    await openMenu();
    await act(async () => button('로그아웃').click());
    expect(confirm).toHaveBeenCalledExactlyOnceWith(
      '저장하지 않은 메모 1개가 있습니다. 이동하면 입력한 내용이 사라집니다. 이동할까요?'
    );
    expect(logout).not.toHaveBeenCalled();
    expect(countUnsavedMemos()).toBe(1);
  });

  it('keeps the memo on the page when the confirmed logout fails', async () => {
    confirm.mockReturnValue(true);
    logout.mockResolvedValueOnce({ error: '로그아웃하지 못했습니다.' });
    await openMenu();
    await act(async () => button('로그아웃').click());
    expect(confirm).toHaveBeenCalledOnce();
    expect(logout).toHaveBeenCalledOnce();
    expect(countUnsavedMemos()).toBe(1);
  });
});
