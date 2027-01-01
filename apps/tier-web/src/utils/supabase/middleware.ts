import { buildSignInHref, requiresSignIn } from '@/utils/auth-redirect';
import { createServerClient } from '@supabase/ssr';
import { isAuthSessionMissingError } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options));
        },
      },
    }
  );

  // IMPORTANT: Avoid writing any logic between createServerClient and
  // supabase.auth.getUser(). A simple mistake could make it very hard to debug
  // issues with users being randomly logged out.

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  // A rejected refresh token comes back as a provider error, but the client clears the session cookies with it.
  const changedCookies = supabaseResponse.cookies.getAll();
  const sessionCleared = changedCookies.length > 0 && changedCookies.every(({ value }) => value === '');
  const signedOut = !user && (!error || isAuthSessionMissingError(error) || sessionCleared);

  // Only a confirmed missing session goes to sign-in; provider failures reach the page, which shows a retry.
  // Server actions (POST) keep their own permission checks instead of being redirected.
  const { pathname, search } = request.nextUrl;
  if (signedOut && request.method === 'GET' && requiresSignIn(pathname)) {
    const redirectResponse = NextResponse.redirect(new URL(buildSignInHref(`${pathname}${search}`), request.url));
    changedCookies.forEach(cookie => redirectResponse.cookies.set(cookie));
    return redirectResponse;
  }

  // IMPORTANT: You *must* return the supabaseResponse object as it is. If you're
  // creating a new response object with NextResponse.next() make sure to:
  // 1. Pass the request in it, like so:
  //    const myNewResponse = NextResponse.next({ request })
  // 2. Copy over the cookies, like so:
  //    myNewResponse.cookies.setAll(supabaseResponse.cookies.getAll())
  // 3. Change the myNewResponse object to fit your needs, but avoid changing
  //    the cookies!
  // 4. Finally:
  //    return myNewResponse
  // If this is not done, you may be causing the browser and server to go out
  // of sync and terminate the user's session prematurely!

  return supabaseResponse;
}
