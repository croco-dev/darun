'use client';

import { useApolloClient } from '@apollo/client/react';
import { useLocale } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { findIntentSuggestions, type IntentSuggestion } from './findSearchSuggestions';
import { parseSearchIntent } from './searchIntent';

/** The comparison or alternatives page a submitted query asks for, or null when it names no known service. */
export function useSearchIntentSuggestion(query: string): { loading: boolean; suggestion: IntentSuggestion | null } {
  const client = useApolloClient();
  const locale = useLocale();
  const intent = useMemo(() => parseSearchIntent(query), [query]);
  const [answer, setAnswer] = useState<{ intent: typeof intent; suggestion: IntentSuggestion | null }>();

  useEffect(() => {
    if (!intent) return;
    let current = true;
    void findIntentSuggestions(client, intent, locale)
      .then(([suggestion]) => suggestion ?? null)
      .catch((error: unknown) => {
        console.error('Search intent lookup failed:', error);
        return null;
      })
      .then(suggestion => {
        if (current) setAnswer({ intent, suggestion });
      });
    return () => {
      current = false;
    };
  }, [client, intent, locale]);

  if (!intent) return { loading: false, suggestion: null };
  return answer?.intent === intent
    ? { loading: false, suggestion: answer.suggestion }
    : { loading: true, suggestion: null };
}
