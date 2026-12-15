import { createClient } from '@/utils/supabase/server';
import { isAuthSessionMissingError } from '@supabase/supabase-js';
import { redirect, unstable_rethrow } from 'next/navigation';

export class AdminAccessError extends Error {
  constructor() {
    super('관리자 권한을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    this.name = 'AdminAccessError';
  }
}

type AdminAccess =
  | { status: 'admin'; admin: { id: string; is_admin: boolean } }
  | { status: 'signed-out' }
  | { status: 'forbidden' };

/** Tells a signed-out visitor apart from a signed-in member without admin rights; provider failures throw. */
export async function getAdminAccess(): Promise<AdminAccess> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError) {
      if (isAuthSessionMissingError(authError)) return { status: 'signed-out' };
      throw authError;
    }
    if (!user) return { status: 'signed-out' };
    if (!user.email) return { status: 'forbidden' };

    const { data, error } = await supabase.from('users').select('id,is_admin').eq('email', user.email).maybeSingle();
    if (error) throw error;
    // The users row must belong to the signed-in account, not just share its email.
    return data?.is_admin === true && data.id === user.id ? { status: 'admin', admin: data } : { status: 'forbidden' };
  } catch (error) {
    unstable_rethrow(error);
    throw new AdminAccessError();
  }
}

export async function checkIsAdmin() {
  return (await getAdminAccess()).status === 'admin';
}

export async function requireAdmin() {
  const access = await getAdminAccess();
  if (access.status !== 'admin') redirect('/');
  return access.admin;
}
