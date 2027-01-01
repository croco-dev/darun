'use server';

import { createClient } from '@/utils/supabase/server';
import { revalidatePath } from 'next/cache';
import { getPasswordUpdateErrorMessage } from './password-errors';

interface ActionState {
  error?: string;
  message?: string;
  success?: boolean;
}

/** The provider's password hash takes no more than this many UTF-8 bytes. */
const MAX_PASSWORD_BYTES = 72;

export async function updatePassword(prevState: ActionState, formData: FormData): Promise<ActionState> {
  const supabase = await createClient();

  const password = formData.get('password') as string;
  const confirmPassword = formData.get('confirmPassword') as string;

  if (password !== confirmPassword) {
    return { error: '비밀번호가 일치하지 않습니다.' };
  }

  if (password.length < 6) {
    return { error: '비밀번호는 6자 이상이어야 합니다.' };
  }

  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    return { error: '비밀번호가 너무 깁니다. 영문·숫자 72자, 한글 24자 이내의 더 짧은 비밀번호를 입력해 주세요.' };
  }

  const { error } = await supabase.auth.updateUser({
    password: password,
  });

  if (error) {
    console.error('Failed to update password:', error);
    return { error: getPasswordUpdateErrorMessage(error) };
  }

  revalidatePath('/settings');
  return { success: true, message: '비밀번호를 변경했습니다.' };
}
