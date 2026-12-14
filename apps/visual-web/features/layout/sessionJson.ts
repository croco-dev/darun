'use client';

import { useCallback, useSyncExternalStore } from 'react';

type Entry = {
  value: unknown;
  loading: boolean;
  readonly listeners: Set<() => void>;
};

const entries = new Map<string, Entry>();

function entryFor(path: string): Entry {
  let entry = entries.get(path);
  if (!entry) {
    entry = { value: undefined, loading: false, listeners: new Set() };
    entries.set(path, entry);
  }
  return entry;
}

function load(path: string, entry: Entry) {
  entry.loading = true;
  fetch(path)
    .then(response => {
      if (!response.ok) throw new Error(`${path} answered ${response.status}`);
      return response.json() as Promise<unknown>;
    })
    .then(
      value => {
        entry.value = value;
        entry.listeners.forEach(listener => listener());
      },
      // A failed read stays unknown; the next component that mounts asks again.
      () => {
        entry.loading = false;
      }
    );
}

/**
 * JSON from a same-origin GET, requested once per page session and shared by every component that reads it.
 * `undefined` while the request is in flight and after it fails; the server render always sees `undefined`.
 */
export function useSessionJson(path: string): unknown {
  const entry = entryFor(path);
  const subscribe = useCallback(
    (listener: () => void) => {
      entry.listeners.add(listener);
      if (!entry.loading && entry.value === undefined) load(path, entry);
      return () => entry.listeners.delete(listener);
    },
    [entry, path]
  );
  return useSyncExternalStore(
    subscribe,
    () => entry.value,
    () => undefined
  );
}

/** Forgets every read so the next component asks again. Tests use it to start each case from a fresh session. */
export function clearSessionJson() {
  entries.clear();
}
