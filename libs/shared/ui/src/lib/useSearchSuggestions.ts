'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const DEBOUNCE_MS = 300;
const MAX_QUERY_LENGTH = 100;

type SearchSuggestionsOptions = {
  /** Keeps the last list on screen until the next answer, instead of closing it at every key. */
  keepPrevious?: boolean;
};

/** Debounces a typeahead search and drops answers that arrive after a newer query. `search` must be stable. */
export function useSearchSuggestions<T>(
  search: (query: string) => Promise<readonly T[]>,
  { keepPrevious = false }: SearchSuggestionsOptions = {}
) {
  const [suggestions, setSuggestions] = useState<readonly T[]>([]);
  const [isSearching, setIsSearching] = useState(false);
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
    setIsSearching(false);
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
      setIsSearching(true);
      debounceTimer.current = setTimeout(async () => {
        debounceTimer.current = null;
        let found: readonly T[] = [];
        try {
          found = await search(trimmed);
        } catch (error) {
          console.error('Search suggestions failed:', error);
        }
        if (requestId !== latestRequestId.current) return;
        setSuggestions(found);
        setIsSearching(false);
      }, DEBOUNCE_MS);
    },
    [cancelPending, clearSuggestions, keepPrevious, search]
  );

  return { suggestions, isSearching, clearSuggestions, suggest };
}
