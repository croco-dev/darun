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
}

interface ListReturn {
  readonly appId: string;
  readonly href: string;
  readonly position?: ListPosition;
  /** Set while the link back is opening the list, so the same list opened any other way starts at the top. */
  readonly isReturning?: boolean;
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
    typeof value.loadedCount === 'number'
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
      isReturning: 'isReturning' in saved && saved.isReturning === true,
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
export function saveListReturn(appId: string, href: string, position?: Omit<ListPosition, 'appId'>) {
  if (!position) {
    save({ appId, href });
    return;
  }
  save({ appId, href, position: { appId, ...position } });
  keepInHistory({ appId, ...position });
}

export function readListReturn(appId: string): string {
  const saved = readSaved();
  if (saved?.appId !== appId || !saved.href.startsWith('/') || saved.href.startsWith('//')) return DEFAULT_LIST_HREF;
  return LIST_PATHS.has(new URL(saved.href, window.location.origin).pathname) ? saved.href : DEFAULT_LIST_HREF;
}

/** Called when the detail page leads back to the list through a new history entry. */
export function requestListRestore(appId: string) {
  const saved = readSaved();
  if (saved?.appId === appId && saved.position) save({ ...saved, isReturning: true });
}

/** The position to restore in the list that is open now, or `null` when it was opened anew. */
export function readListPosition(): ListPosition | null {
  const saved = readSaved();
  if (saved?.isReturning) {
    save({ ...saved, isReturning: false });
    const isSameList = saved.href === `${window.location.pathname}${window.location.search}`;
    if (isSameList && saved.position) keepInHistory(saved.position);
  }
  const position: unknown = window.history.state?.[HISTORY_KEY];
  return isListPosition(position) ? position : null;
}

/** Called once the reader has moved on from the restored position. */
export function forgetListPosition() {
  keepInHistory(undefined);
}
