/** Returns the requested address only when it opens an admin page other than the login pages themselves. */
export function readAdminPath(value: string | null): string | null {
  if (!value?.startsWith('/')) return null;
  try {
    // Browsers also read `/\host` and `/<tab>/host` as another site, so the parsed address decides.
    const { origin, pathname } = new URL(value, window.location.origin);
    if (origin !== window.location.origin || pathname.startsWith('//') || pathname.startsWith('/auth')) return null;
    return value;
  } catch {
    return null;
  }
}

const AUTO_REDIRECTED_KEY = 'admin-login-auto-redirected';

/**
 * Allows one automatic redirect until an admin page opens. The server can still send this browser back to the login
 * page, for example after the session was revoked, and the mark has to survive that page load to stop a loop.
 */
export function claimAutoRedirect(): boolean {
  try {
    if (sessionStorage.getItem(AUTO_REDIRECTED_KEY) !== null) return false;
    sessionStorage.setItem(AUTO_REDIRECTED_KEY, 'true');
    return true;
  } catch {
    return false;
  }
}

export function releaseAutoRedirect() {
  try {
    sessionStorage.removeItem(AUTO_REDIRECTED_KEY);
  } catch {
    // Without storage no redirect was ever claimed.
    return;
  }
}
