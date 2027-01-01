export function getAuthRedirect(next: string | null, origin: string): URL {
  const fallback = new URL('/', origin);
  if (!next || !next.startsWith('/') || next.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(next)) return fallback;
  try {
    const decoded = decodeURIComponent(next);
    if (decoded.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(decoded)) return fallback;
    const destination = new URL(next, origin);
    return destination.origin === fallback.origin && !destination.username && !destination.password
      ? destination
      : fallback;
  } catch {
    return fallback;
  }
}

const PATH_ONLY_ORIGIN = 'http://path.invalid';

/** A same-site path for `next`, or `/` when the value could leave the site. */
export function getSafeRedirectPath(next: unknown): string {
  const destination = getAuthRedirect(typeof next === 'string' ? next : null, PATH_ONLY_ORIGIN);
  // Dot segments are resolved only now, so `/.//host` becomes `//host`, which a browser reads as another site.
  if (/^\/[\/\\]/.test(destination.pathname)) return '/';
  return `${destination.pathname}${destination.search}${destination.hash}`;
}

function withReturnPath(pathname: string, next: unknown): string {
  const path = getSafeRedirectPath(next);
  return path === '/' ? pathname : `${pathname}?next=${encodeURIComponent(path)}`;
}

export function buildSignInHref(next: string): string {
  return withReturnPath('/auth/signin', next);
}

export function buildForgotPasswordHref(next: string): string {
  return withReturnPath('/auth/forgot-password', next);
}

export function buildProfileSyncHref(next: unknown): string {
  return withReturnPath('/auth/profile-sync', next);
}

/** Where a password reset link lands; signup links carry no destination, so this also tells the two links apart. */
export const PASSWORD_RESET_DESTINATION = '/settings';

const SIGNED_IN_PATHS = ['/admin', '/settings'];

export function requiresSignIn(pathname: string): boolean {
  return SIGNED_IN_PATHS.some(path => pathname === path || pathname.startsWith(`${path}/`));
}
