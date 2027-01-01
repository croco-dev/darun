'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import type { SearchSuggestionsStatus } from '../lib/useSearchSuggestions';
import { cn } from '../lib/utils';

type SearchSuggestionListProps<T> = {
  inputId: string;
  inputRef: RefObject<HTMLInputElement | null>;
  inputValue: string;
  suggestions: readonly T[];
  status: SearchSuggestionsStatus;
  label: string;
  searchingText: string;
  /** Shown when the lookup failed. The form still submits, so it should say so. */
  failedText: string;
  /** Read out once an answer arrives; zero means nothing matched. */
  countText: (count: number) => string;
  renderSuggestion: (suggestion: T) => ReactNode;
  onSelect: (suggestion: T) => void;
  onClose: () => void;
  /** Asks again for the current text when the reader presses the down arrow on a closed list. */
  onReopen: () => void;
};

export const searchSuggestionListId = (inputId: string) => `${inputId}-suggest-listbox`;

/** The options below a `role="combobox"` input. Keyboard handling is attached to the input's form. */
export function SearchSuggestionList<T extends { id: string }>({
  inputId,
  inputRef,
  inputValue,
  suggestions,
  status,
  label,
  searchingText,
  failedText,
  countText,
  renderSuggestion,
  onSelect,
  onClose,
  onReopen,
}: SearchSuggestionListProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const activeIndexRef = useRef(activeIndex);
  const listboxId = searchSuggestionListId(inputId);

  const hasQuery = inputValue.trim().length > 0;
  const hasResults = suggestions.length > 0;
  const notice =
    !hasQuery || hasResults ? null : status === 'searching' ? searchingText : status === 'failed' ? failedText : null;

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    if (activeIndex >= 0 && activeIndex < suggestions.length) {
      input.setAttribute('aria-activedescendant', `${inputId}-suggest-option-${activeIndex}`);
    } else {
      input.removeAttribute('aria-activedescendant');
    }
    return () => input.removeAttribute('aria-activedescendant');
  }, [activeIndex, inputId, inputRef, suggestions]);
  // Sync latest callbacks into refs via effect (not during render)
  const callbacksRef = useRef({ onSelect, onClose, onReopen });
  useEffect(() => {
    callbacksRef.current = { onSelect, onClose, onReopen };
  }, [onSelect, onClose, onReopen]);

  // While a newer query is running the list still answers the previous one, so Enter has no choice to open.
  const suggestionsRef = useRef(suggestions);
  const statusRef = useRef(status);
  useEffect(() => {
    if (suggestionsRef.current === suggestions && statusRef.current === status) return;
    suggestionsRef.current = suggestions;
    statusRef.current = status;
    activeIndexRef.current = -1;
    setActiveIndex(-1);
  }, [suggestions, status]);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;

    const ownerDocument = input.ownerDocument;
    function isInsideSearch(target: EventTarget | null) {
      return target instanceof Node && (target === input || containerRef.current?.contains(target));
    }

    function handleClick(event: MouseEvent) {
      if (statusRef.current !== 'idle' && !isInsideSearch(event.target)) {
        callbacksRef.current.onClose();
      }
    }

    function handleFocusOut(event: FocusEvent) {
      if (statusRef.current !== 'idle' && isInsideSearch(event.target) && !isInsideSearch(event.relatedTarget)) {
        callbacksRef.current.onClose();
      }
    }

    ownerDocument.addEventListener('click', handleClick);
    ownerDocument.addEventListener('focusout', handleFocusOut);
    return () => {
      ownerDocument.removeEventListener('click', handleClick);
      ownerDocument.removeEventListener('focusout', handleFocusOut);
    };
  }, [inputRef]);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  // Track the confirmation key even when focus moves within the form.
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    const form = input.form;
    const keyboardTarget: HTMLElement = form ?? input;
    const ownerDocument = input.ownerDocument;
    let confirmingComposition = false;

    function isEnterKey(event: KeyboardEvent) {
      return event.key === 'Enter' || event.code === 'Enter' || event.code === 'NumpadEnter';
    }

    function handleKeyUp(event: KeyboardEvent) {
      if (isEnterKey(event)) confirmingComposition = false;
    }

    function guardImplicitClick(event: MouseEvent) {
      if (
        !confirmingComposition ||
        ownerDocument.activeElement !== input ||
        event.detail !== 0 ||
        !(event.target instanceof Element) ||
        !event.target.closest('button[type="submit"]')
      ) {
        return;
      }
      // Stop implicit activation before it reaches the outside-click listener.
      event.preventDefault();
      event.stopPropagation();
    }

    function guardSubmit(event: SubmitEvent) {
      if (!confirmingComposition || event.submitter) return;
      event.preventDefault();
      event.stopPropagation();
    }

    function handleKeyDown(event: KeyboardEvent) {
      const fromSearchInput = event.target === input;
      // Some browsers report the confirmation key after compositionend, with keyCode 229.
      const isImeKey = event.isComposing || event.keyCode === 229;
      if (isEnterKey(event)) {
        confirmingComposition = (fromSearchInput && isImeKey) || (event.repeat && confirmingComposition);
        if (confirmingComposition) {
          // Leave composition to the IME, but a held Enter must not activate form controls.
          if (!fromSearchInput || !isImeKey) event.preventDefault();
          return;
        }
      }
      if (!fromSearchInput || isImeKey) return;

      const items = callbacksRef.current;
      const suggestions = suggestionsRef.current;

      if (event.key === 'ArrowDown') {
        if (statusRef.current === 'searching') return;
        if (suggestions.length === 0) {
          if (statusRef.current === 'idle') items.onReopen();
          return;
        }
        event.preventDefault();
        const next = activeIndexRef.current < suggestions.length - 1 ? activeIndexRef.current + 1 : 0;
        activeIndexRef.current = next;
        setActiveIndex(next);
      } else if (event.key === 'ArrowUp') {
        if (suggestions.length === 0 || statusRef.current === 'searching') return;
        event.preventDefault();
        const next = activeIndexRef.current > 0 ? activeIndexRef.current - 1 : suggestions.length - 1;
        activeIndexRef.current = next;
        setActiveIndex(next);
      } else if (event.key === 'Enter') {
        const currentIdx = activeIndexRef.current;
        if (currentIdx >= 0 && currentIdx < suggestions.length) {
          event.preventDefault();
          items.onSelect(suggestions[currentIdx]);
        }
      } else if (event.key === 'Escape') {
        event.preventDefault();
        items.onClose();
      }
    }

    // Guard implicit submission without canceling the IME's keydown default action.
    keyboardTarget.addEventListener('keydown', handleKeyDown);
    ownerDocument.addEventListener('keyup', handleKeyUp, true);
    form?.addEventListener('click', guardImplicitClick, true);
    form?.addEventListener('submit', guardSubmit, true);
    return () => {
      keyboardTarget.removeEventListener('keydown', handleKeyDown);
      ownerDocument.removeEventListener('keyup', handleKeyUp, true);
      form?.removeEventListener('click', guardImplicitClick, true);
      form?.removeEventListener('submit', guardSubmit, true);
    };
  }, [inputRef]);

  return (
    <div ref={containerRef} className="absolute top-full right-0 left-0 z-30 mt-2">
      <p role="status" className="sr-only">
        {notice ?? (hasQuery && status === 'done' ? countText(suggestions.length) : '')}
      </p>
      {hasResults ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={label}
          className="overflow-hidden rounded-xl border border-border bg-background shadow-lg"
        >
          {suggestions.map((suggestion, index) => (
            <li
              key={suggestion.id}
              id={`${inputId}-suggest-option-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              className={cn(
                'flex min-h-11 cursor-pointer items-center gap-2.5 px-3.5 py-2.5 text-sm text-foreground select-none transition-colors hover:bg-muted motion-reduce:transition-none',
                index === activeIndex && 'bg-muted'
              )}
              onMouseMove={() => {
                if (status !== 'searching') setActiveIndex(index);
              }}
              onMouseDown={event => {
                event.preventDefault();
                if (event.button !== 0) return;
                onSelect(suggestion);
              }}
            >
              {renderSuggestion(suggestion)}
            </li>
          ))}
        </ul>
      ) : notice ? (
        <div
          aria-hidden="true"
          className="flex min-h-11 items-center rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-muted-foreground shadow-lg select-none"
        >
          {notice}
        </div>
      ) : null}
    </div>
  );
}
