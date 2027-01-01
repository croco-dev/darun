import type { SavesTab } from './useSavesPage';

/** The first page of a saved list tab. Page cursors belong to one account, so they are never part of it. */
export function savesTabHref(tab: SavesTab) {
  return tab === 'screenshots' ? '/saves' : `/saves?tab=${tab}`;
}
