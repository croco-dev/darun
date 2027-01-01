const STORAGE_KEY = 'tier:list-return';
const LIST_PATHS = new Set(['/', '/apps', '/new', '/changes']);

export const DEFAULT_LIST_HREF = '/apps';

/** Remembers which list opened an app, so its detail page can lead back to that same list. */
export function saveListReturn(appId: string, href: string) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ appId, href }));
  } catch {
    // Without storage the detail page falls back to the full app list.
  }
}

export function readListReturn(appId: string): string {
  try {
    const saved: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!saved || typeof saved !== 'object' || !('appId' in saved) || !('href' in saved)) return DEFAULT_LIST_HREF;
    const { appId: savedAppId, href } = saved;
    if (savedAppId !== appId || typeof href !== 'string' || !href.startsWith('/') || href.startsWith('//')) {
      return DEFAULT_LIST_HREF;
    }
    return LIST_PATHS.has(new URL(href, window.location.origin).pathname) ? href : DEFAULT_LIST_HREF;
  } catch {
    return DEFAULT_LIST_HREF;
  }
}
