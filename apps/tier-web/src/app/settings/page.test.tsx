import { AuthRetryableFetchError, AuthSessionMissingError } from '@supabase/supabase-js';
import { expect, it, vi } from 'vitest';
import SettingsPage from './page';

const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({ auth: { getUser } }) }));
vi.mock('./components/PasswordChangeForm', () => ({ PasswordChangeForm: () => null }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

it('인증 서버에 연결하지 못하면 로그인으로 보내지 않고 다시 시도할 오류로 알린다', async () => {
  const failure = new AuthRetryableFetchError('unavailable', 503);
  getUser.mockResolvedValueOnce({ data: { user: null }, error: failure });
  await expect(SettingsPage()).rejects.toBe(failure);

  getUser.mockResolvedValueOnce({ data: { user: null }, error: new AuthSessionMissingError() });
  await expect(SettingsPage()).rejects.toThrow('redirect:/auth/signin?next=%2Fsettings');
});
