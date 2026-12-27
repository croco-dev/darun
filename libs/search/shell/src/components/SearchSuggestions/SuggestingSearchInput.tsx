'use client';

import { useApolloClient } from '@apollo/client/react';
import { SearchSuggestionList, searchSuggestionListId, useSearchSuggestions } from '@darun/ui';
import { useNavigate } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { type ComponentProps, useCallback, useEffect, useId, useRef } from 'react';
import { findSearchSuggestions, type SearchSuggestion } from './findSearchSuggestions';
import { SuggestionRow } from './SuggestionRow';
import { trackIntentSelection } from './trackIntentSelection';

type SuggestingSearchInputProps = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'ref' | 'id'> & {
  value: string;
  onValueChange: (value: string) => void;
  inputRef?: { current: HTMLInputElement | null };
};

/** The search field of the site header and home page. It must sit in a positioned form, which anchors the list. */
export function SuggestingSearchInput({ value, onValueChange, inputRef, ...inputProps }: SuggestingSearchInputProps) {
  const t = useTranslations('Search.suggestions');
  const locale = useLocale();
  const client = useApolloClient();
  const navigate = useNavigate();
  const inputId = useId();
  const ownRef = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? ownRef;
  const search = useCallback((query: string) => findSearchSuggestions(client, query, locale), [client, locale]);
  const { suggestions, status, clearSuggestions, suggest } = useSearchSuggestions(search, { keepPrevious: true });
  const isOpen = suggestions.length > 0;

  useEffect(() => {
    const form = ref.current?.form;
    form?.addEventListener('submit', clearSuggestions);
    return () => form?.removeEventListener('submit', clearSuggestions);
  }, [clearSuggestions, ref]);

  const select = (suggestion: SearchSuggestion) => {
    clearSuggestions();
    if (suggestion.kind === 'compare' || suggestion.kind === 'alternatives') trackIntentSelection(suggestion);
    navigate(suggestion.href);
  };

  return (
    <>
      <input
        {...inputProps}
        ref={ref}
        id={inputId}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={isOpen}
        aria-controls={isOpen ? searchSuggestionListId(inputId) : undefined}
        autoComplete="off"
        value={value}
        onChange={event => {
          onValueChange(event.target.value);
          suggest(event.target.value);
        }}
      />
      <SearchSuggestionList
        inputId={inputId}
        inputRef={ref}
        inputValue={value}
        suggestions={suggestions}
        status={status}
        label={t('label')}
        searchingText={t('searching')}
        failedText={t('failed')}
        countText={count => t('count', { count })}
        renderSuggestion={suggestion => <SuggestionRow suggestion={suggestion} />}
        onSelect={select}
        onClose={clearSuggestions}
        onReopen={() => suggest(value)}
      />
    </>
  );
}
