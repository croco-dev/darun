'use client';

import { useSessionJson } from './sessionJson';

/** Served by `app/api/nav-availability`, which reads the API once per cache window. */
export const VISUAL_NAV_AVAILABILITY_PATH = '/api/nav-availability';

const NO_EMPTY_TABS: ReadonlySet<string> = new Set();

/**
 * Tabs whose list has nothing published yet, read once per session.
 * A tab counts as empty only after a successful read, so a slow or failed read keeps every tab.
 */
export function useEmptyVisualTabs(): ReadonlySet<string> {
  const body = useSessionJson(VISUAL_NAV_AVAILABILITY_PATH);
  const emptyTabs: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'emptyTabs') : undefined;
  if (!Array.isArray(emptyTabs)) return NO_EMPTY_TABS;
  return new Set(emptyTabs.filter((tab): tab is string => typeof tab === 'string'));
}
