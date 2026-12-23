'use client';

import { useSyncExternalStore } from 'react';

// Every add-to-compare control on the site shares this list, and the compare tray reads it.
const STORAGE_KEY = 'compare-products';
const UPDATED_EVENT = 'compare-updated';
export const MAX_COMPARE_ITEMS = 2;
const EMPTY_LIST: readonly string[] = [];

let cachedRaw: string | null = null;
let cachedList: readonly string[] = EMPTY_LIST;

function subscribeCompareList(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(UPDATED_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(UPDATED_EVENT, callback);
  };
}

/** The stored list. Rendered lists stay empty until hydration ends, so writes must start from this one. */
export function getCompareListSnapshot(): readonly string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      cachedList =
        Array.isArray(parsed) && parsed.every(item => typeof item === 'string')
          ? parsed.slice(0, MAX_COMPARE_ITEMS)
          : EMPTY_LIST;
    }
    return cachedList;
  } catch {
    return EMPTY_LIST;
  }
}

const getServerCompareListSnapshot = () => EMPTY_LIST;

export function useCompareList() {
  return useSyncExternalStore(subscribeCompareList, getCompareListSnapshot, getServerCompareListSnapshot);
}

/** Throws when the browser refuses the write, so callers can tell the person nothing changed. */
export function writeCompareList(list: readonly string[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(UPDATED_EVENT));
}
