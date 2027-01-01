'use server';

import { buildProfileSyncHref, getSafeRedirectPath, PASSWORD_RESET_DESTINATION } from '@/utils/auth-redirect';
import { ensureUserProfile } from '@/utils/ensure-user-profile';
import { createClient } from '@/utils/supabase/server';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { isAuthUnavailable } from './auth-errors';

interface ActionState {
  error?: string;
  message?: string;
}

const AUTH_UNAVAILABLE_MESSAGE = '로그인 서버가 응답하지 않습니다. 잠시 후 다시 시도해 주세요.';

export async function login(prevState: ActionState, formData: FormData): Promise<ActionState> {
  const supabase = await createClient();

  const data = {
    email: formData.get('email') as string,
    password: formData.get('password') as string,
  };

  const { data: authData, error } = await supabase.auth.signInWithPassword(data);

  if (error) {
    if (isAuthUnavailable(error)) return { error: AUTH_UNAVAILABLE_MESSAGE };
    return { error: '로그인하지 못했습니다. 이메일과 비밀번호, 이메일 인증 여부를 확인해 주세요.' };
  }

  if (!authData.user || !(await ensureUserProfile(authData.user))) {
    redirect(buildProfileSyncHref(formData.get('next')));
  }

  revalidatePath('/', 'layout');
  redirect(getSafeRedirectPath(formData.get('next')));
}

export async function requestPasswordReset(prevState: ActionState, formData: FormData): Promise<ActionState> {
  const email = formData.get('email');
  if (typeof email !== 'string' || !email.trim()) {
    return { error: '이메일을 입력해 주세요.' };
  }

  const supabase = await createClient();
  const origin = (await headers()).get('origin') ?? process.env.NEXT_PUBLIC_SITE_URL ?? 'https://tier.darun.io';
  // The existing callback exchanges the recovery code and then opens settings, where the password is changed.
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(PASSWORD_RESET_DESTINATION)}`,
  });

  // Only registered addresses reach the provider's sending limits, so reporting them would tell who has an account.
  if (error && error.code !== 'over_email_send_rate_limit') {
    return { error: '재설정 메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.' };
  }

  // The same answer for unknown addresses keeps registered emails private, so it cannot say that a mail was sent.
  return {
    message:
      '재설정 요청을 접수했습니다. 가입한 이메일이면 받은 메일의 링크를 이 브라우저에서 열어 주세요. 몇 분이 지나도 메일이 오지 않거나 링크가 열리지 않으면 다시 요청해 주세요.',
  };
}

export async function signup(prevState: ActionState, formData: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const origin = (await headers()).get('origin');

  const data = {
    email: formData.get('email') as string,
    password: formData.get('password') as string,
    options: {
      emailRedirectTo: `${origin}/auth/callback`,
    },
  };

  const { data: authData, error } = await supabase.auth.signUp(data);

  if (error) {
    if (isAuthUnavailable(error)) return { error: AUTH_UNAVAILABLE_MESSAGE };
    return { error: '회원가입을 완료하지 못했습니다. 이메일과 비밀번호를 확인한 뒤 다시 시도해 주세요.' };
  }

  // Supabase can return an obfuscated user for an existing confirmed email.
  if (authData.user && authData.user.identities?.length !== 0 && !(await ensureUserProfile(authData.user))) {
    redirect('/auth/profile-sync');
  }

  revalidatePath('/', 'layout');
  return {
    message:
      '가입 요청을 접수했습니다. 인증 이메일이 도착하면 링크를 이 브라우저에서 열어 주세요. 이미 가입한 이메일이라면 로그인해 주세요.',
  };
}

export async function retryUserProfile(prevState?: ActionState, formData?: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error && isAuthUnavailable(error)) return { error: AUTH_UNAVAILABLE_MESSAGE };
  if (error || !user) {
    return { error: '이메일 인증을 마친 뒤 같은 계정으로 로그인해 주세요. 계정을 다시 만들 필요는 없습니다.' };
  }
  if (!(await ensureUserProfile(user))) {
    return { error: '앱 사용자 정보를 아직 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
  }
  revalidatePath('/', 'layout');
  redirect(getSafeRedirectPath(formData?.get('next')));
}

export async function logout(): Promise<ActionState> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      return { error: '로그아웃하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
    }
  } catch {
    return { error: '로그아웃하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
  }
  revalidatePath('/', 'layout');
  redirect('/auth/signin');
}
