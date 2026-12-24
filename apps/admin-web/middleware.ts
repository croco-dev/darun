import { authChecker, initAuthProvider } from '@darun/provider-auth/server';
import { CookieAttributes, Cookies } from 'next-client-cookies';
import { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { container } from './app/container';

initAuthProvider({ authServiceFactory: () => container.createAuthService() });

const DAY_IN_MILLISECONDS = 1000 * 60 * 60 * 24;

function normalizeSameSite(sameSite?: CookieAttributes['sameSite']): 'strict' | 'lax' | 'none' | undefined {
  if (!sameSite) {
    return undefined;
  }

  const normalized = sameSite.toLowerCase();
  if (normalized === 'strict' || normalized === 'lax' || normalized === 'none') {
    return normalized;
  }

  return undefined;
}

function toExpires(expires?: CookieAttributes['expires']): Date | undefined {
  if (typeof expires === 'number') {
    return new Date(Date.now() + expires * DAY_IN_MILLISECONDS);
  }

  return expires;
}

export async function middleware(request: NextRequest) {
  const response = NextResponse.next();

  function getCookie(name: string): string | undefined;
  function getCookie(): { [key: string]: string };
  function getCookie(name?: string): string | { [key: string]: string } | undefined {
    if (name) {
      return request.cookies.get(name)?.value;
    }

    return request.cookies.getAll().reduce<{ [key: string]: string }>((acc, cookie) => {
      acc[cookie.name] = cookie.value;
      return acc;
    }, {});
  }

  const cookies: Cookies = {
    remove(name: string, options?: CookieAttributes) {
      response.cookies.delete({
        name,
        domain: options?.domain,
        path: options?.path,
        secure: options?.secure,
        sameSite: normalizeSameSite(options?.sameSite),
      });
    },
    set(name: string, value: string, options?: CookieAttributes) {
      response.cookies.set(name, value, {
        domain: options?.domain,
        expires: toExpires(options?.expires),
        path: options?.path,
        secure: options?.secure,
        sameSite: normalizeSameSite(options?.sameSite),
      });
    },
    get: getCookie,
    toString() {
      return request.cookies.toString();
    },
  };

  // A revoked session rejects here instead of answering `false`; signing in again is the way out of both.
  const isAdmin = await authChecker.getIsAdmin(cookies).catch((error: unknown) => {
    console.error('Admin session check failed', error);
    return false;
  });

  if (!isAdmin) {
    const loginUrl = new URL('/auth/login', request.url);
    const cleanUrl = request.nextUrl.clone();
    cleanUrl.searchParams.delete('_rsc');
    const destination = cleanUrl.pathname + cleanUrl.search;
    if (destination && destination !== '/' && !destination.startsWith('/auth')) {
      loginUrl.searchParams.set('redirect', destination);
    }
    return NextResponse.redirect(loginUrl);
  }

  const isNextRouterRequest =
    request.headers.get('rsc') === '1' ||
    Boolean(request.headers.get('next-router-prefetch')) ||
    Boolean(request.headers.get('next-router-state-tree')) ||
    Boolean(request.headers.get('next-url'));

  if (
    (request.method === 'GET' || request.method === 'HEAD') &&
    request.nextUrl.searchParams.has('_rsc') &&
    !isNextRouterRequest
  ) {
    const cleanUrl = request.nextUrl.clone();
    cleanUrl.searchParams.delete('_rsc');
    const redirectResponse = NextResponse.redirect(cleanUrl);
    for (const cookie of response.cookies.getAll()) {
      redirectResponse.cookies.set(cookie);
    }
    return redirectResponse;
  }

  return response;
}

export const config = {
  // `images` holds public/ assets (favicons, the default product logo) that the login page also needs.
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|images/|auth).*)'],
};
