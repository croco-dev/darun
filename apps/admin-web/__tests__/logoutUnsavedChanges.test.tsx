// @vitest-environment jsdom
import { UnsavedChangesGuard } from '@darun/ui-admin';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Navbar } from '../layouts/Navbar/Navbar';

const { navigate, signOut } = vi.hoisted(() => ({ navigate: vi.fn(), signOut: vi.fn() }));

vi.mock('@darun/utils-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/utils-router')>()),
  useNavigate: () => navigate,
  usePathname: () => '/companies/toss',
}));
vi.mock('@darun/provider-auth/client', () => ({ useAuthService: () => ({ signOut }) }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function mountForm(savedName = '토스') {
  render(
    <>
      <Navbar />
      <input aria-label="회사 이름" defaultValue={savedName} />
      <UnsavedChangesGuard unsaved={() => screen.getByLabelText<HTMLInputElement>('회사 이름').value !== savedName} />
    </>
  );
}
const logout = (init?: MouseEventInit) => fireEvent.click(screen.getByRole('button', { name: '로그아웃' }), init);

it.each([undefined, { metaKey: true }])('저장하지 않은 입력이 있으면 로그아웃하기 전에 묻는다', async init => {
  mountForm();
  const input = screen.getByLabelText<HTMLInputElement>('회사 이름');
  fireEvent.change(input, { target: { value: '토스뱅크' } });

  logout(init);
  expect(screen.getByText('저장하지 않고 나갈까요?')).toBeTruthy();
  expect(signOut).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '계속 수정' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(signOut).not.toHaveBeenCalled();
  expect(input.value).toBe('토스뱅크');

  logout(init);
  fireEvent.click(screen.getByRole('button', { name: '저장하지 않고 나가기' }));
  await waitFor(() => expect(navigate).toHaveBeenCalledExactlyOnceWith('/auth/login'));
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('고친 내용이 없으면 묻지 않고 로그아웃한다', async () => {
  mountForm();
  logout();
  await waitFor(() => expect(navigate).toHaveBeenCalledExactlyOnceWith('/auth/login'));
  expect(screen.queryByRole('dialog')).toBeNull();
});
