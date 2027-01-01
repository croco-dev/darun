import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updatePassword } from './actions';

const { updateUser } = vi.hoisted(() => ({ updateUser: vi.fn() }));
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({ auth: { updateUser } }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

function change(password: string) {
  const data = new FormData();
  data.set('password', password);
  data.set('confirmPassword', password);
  return updatePassword({}, data);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  // The provider stores at most 72 bytes of a password and rejects longer ones with a generic code.
  updateUser.mockImplementation(async ({ password }: { password: string }) => ({
    error: Buffer.byteLength(password) > 72 ? { code: 'validation_failed', status: 400 } : null,
  }));
});

describe('새 비밀번호 길이', () => {
  it.each([
    ['영문 73자', 'a'.repeat(73)],
    ['한글 25자', '가'.repeat(25)],
  ])('%s는 잠시 후 다시 하라고 하지 않고 더 짧게 입력하라고 안내한다', async (_label, password) => {
    const result = await change(password);
    expect(result.error).toContain('더 짧은 비밀번호');
    expect(result.error).not.toContain('잠시 후');
  });

  it.each([
    ['영문 72자', 'a'.repeat(72)],
    ['한글 24자', '가'.repeat(24)],
  ])('%s까지는 바꾼다', async (_label, password) => {
    expect(await change(password)).toMatchObject({ success: true });
  });
});
