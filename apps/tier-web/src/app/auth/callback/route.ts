import { isAuthUnavailable } from '@/app/login/auth-errors';
import { buildProfileSyncHref, getAuthRedirect, PASSWORD_RESET_DESTINATION } from '@/utils/auth-redirect';
import { ensureUserProfile } from '@/utils/ensure-user-profile';
import { createClient } from '@/utils/supabase/server';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/';
  const failure = new URL('/auth/auth-code-error', origin);
  if (next !== PASSWORD_RESET_DESTINATION) failure.searchParams.set('link', 'signup');

  if (!code) return NextResponse.redirect(failure);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    if (isAuthUnavailable(error)) failure.searchParams.set('reason', 'unavailable');
    return NextResponse.redirect(failure);
  }
  if (!data.user || !(await ensureUserProfile(data.user))) {
    return NextResponse.redirect(`${origin}${buildProfileSyncHref(next)}`);
  }
  return NextResponse.redirect(getAuthRedirect(next, origin));
}
