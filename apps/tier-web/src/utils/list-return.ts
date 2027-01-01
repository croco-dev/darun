const STORAGE_KEY = 'tier:list-return';
const HISTORY_KEY = 'tierListPosition';
const LIST_PATHS = new Set(['/', '/apps', '/new', '/changes']);

export const DEFAULT_LIST_HREF = '/apps';

/** Where an app was opened from a list that loads more apps as it is read. */
export interface ListPosition {
  readonly appId: string;
  /** Distance from the top of the screen to the app. */
  readonly top: number;
  /** Apps loaded when it was opened. */
  readonly loadedCount: number;
  /** When it was opened, which tells apart two visits to the same app from the same place. */
  readonly savedAt: number;
}

interface ListReturn {
  readonly appId: string;
  readonly href: string;
  readonly position?: ListPosition;
}

function isListPosition(value: unknown): value is ListPosition {
  return (
    !!value &&
    typeof value === 'object' &&
    'appId' in value &&
    typeof value.appId === 'string' &&
    'top' in value &&
    typeof value.top === 'number' &&
    'loadedCount' in value &&
    typeof value.loadedCount === 'number' &&
    'savedAt' in value &&
    typeof value.savedAt === 'number'
  );
}

function readSaved(): ListReturn | null {
  try {
    const saved: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!saved || typeof saved !== 'object' || !('appId' in saved) || !('href' in saved)) return null;
    const { appId, href } = saved;
    if (typeof appId !== 'string' || typeof href !== 'string') return null;
    return {
      appId,
      href,
      position: 'position' in saved && isListPosition(saved.position) ? saved.position : undefined,
    };
  } catch {
    return null;
  }
}

function save(listReturn: ListReturn) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(listReturn));
  } catch {
    // Without storage the detail page falls back to the full app list.
  }
}

/** Keeps the position on the list's own history entry, so only going back to that entry restores it. */
function keepInHistory(position: ListPosition | undefined) {
  window.history.replaceState({ ...window.history.state, [HISTORY_KEY]: position }, '');
}

/** Remembers which list opened an app, so its detail page can lead back to that same list. */
export function saveListReturn(appId: string, href: string, position?: Omit<ListPosition, 'appId' | 'savedAt'>) {
  if (!position) {
    save({ appId, href });
    return;
  }
  const saved = { appId, ...position, savedAt: Date.now() };
  save({ appId, href, position: saved });
  keepInHistory(saved);
}

export function readListReturn(appId: string): string {
  const saved = readSaved();
  if (saved?.appId !== appId || !saved.href.startsWith('/') || saved.href.startsWith('//')) return DEFAULT_LIST_HREF;
  return LIST_PATHS.has(new URL(saved.href, window.location.origin).pathname) ? saved.href : DEFAULT_LIST_HREF;
}

/** Hands the position to the page that replaced the detail page, if it is the list the app was opened from. */
export function carryListPosition(appId: string) {
  const saved = readSaved();
  if (saved?.appId !== appId || !saved.position) return;
  if (saved.href === `${window.location.pathname}${window.location.search}`) keepInHistory(saved.position);
}

/** The position to restore in the list that is open now, or `null` when it was opened anew. */
export function readListPosition(): ListPosition | null {
  const position: unknown = window.history.state?.[HISTORY_KEY];
  return isListPosition(position) ? position : null;
}

/** Called once the reader has moved on from `restored`; the open list may already keep another position. */
export function forgetListPosition(restored: ListPosition) {
  if (readListPosition()?.savedAt === restored.savedAt) keepInHistory(undefined);
}
