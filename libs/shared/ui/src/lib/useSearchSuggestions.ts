'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const DEBOUNCE_MS = 300;
const MAX_QUERY_LENGTH = 100;

export type SearchSuggestionsStatus = 'idle' | 'searching' | 'done' | 'failed';

type SearchSuggestionsOptions = {
  /** Keeps the last list on screen until the next answer. It answers an older query, so the keyboard cannot pick from it. */
  keepPrevious?: boolean;
};

/** Debounces a typeahead search and drops answers that arrive after a newer query. `search` must be stable. */
export function useSearchSuggestions<T>(
  search: (query: string) => Promise<readonly T[]>,
  { keepPrevious = false }: SearchSuggestionsOptions = {}
) {
  const [suggestions, setSuggestions] = useState<readonly T[]>([]);
  const [status, setStatus] = useState<SearchSuggestionsStatus>('idle');
  const latestRequestId = useRef(0);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelPending = useCallback(() => {
    if (debounceTimer.current !== null) clearTimeout(debounceTimer.current);
    debounceTimer.current = null;
    return ++latestRequestId.current;
  }, []);

  useEffect(() => () => void cancelPending(), [cancelPending]);

  const clearSuggestions = useCallback(() => {
    cancelPending();
    setSuggestions([]);
    setStatus('idle');
  }, [cancelPending]);

  const suggest = useCallback(
    (query: string) => {
      const trimmed = query.trim();
      if (!trimmed || trimmed.length > MAX_QUERY_LENGTH) {
        clearSuggestions();
        return;
      }

      const requestId = cancelPending();
      if (!keepPrevious) setSuggestions([]);
      setStatus('searching');
      debounceTimer.current = setTimeout(async () => {
        debounceTimer.current = null;
        let found: readonly T[] = [];
        let failed = false;
        try {
          found = await search(trimmed);
        } catch (error) {
          failed = true;
          console.error('Search suggestions failed:', error);
        }
        if (requestId !== latestRequestId.current) return;
        setSuggestions(found);
        setStatus(failed ? 'failed' : 'done');
      }, DEBOUNCE_MS);
    },
    [cancelPending, clearSuggestions, keepPrevious, search]
  );

  return { suggestions, status, clearSuggestions, suggest };
}
