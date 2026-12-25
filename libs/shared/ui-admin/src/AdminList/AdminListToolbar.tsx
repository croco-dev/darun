'use client';

import { Search, X, cn, focusRingClassName } from '@darun/ui';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { adminInputBaseClasses } from '../lib/inputBase';

const SEARCH_DELAY_MS = 300;

export function AdminListToolbar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center', className)}>{children}</div>
  );
}

type SearchProps = {
  /** The search applied to the list, from the URL. */
  value: string;
  onSearch: (value: string) => void;
  label: string;
  placeholder?: string;
};

/**
 * Searches as the admin types, once typing pauses. Korean IME composition is not searched until the
 * syllable is complete, so a half-typed jamo never reaches the server.
 */
export function AdminListSearch({ value, onSearch, label, placeholder }: SearchProps) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  const [applied, setApplied] = useState(value);
  // The search this input sent that the URL does not show yet; its echo must not overwrite what was typed since.
  const [sent, setSent] = useState<string | null>(null);
  const composing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  if (value !== applied) {
    setApplied(value);
    if (value !== sent) setDraft(value);
    setSent(null);
  }

  useEffect(() => () => clearTimeout(timer.current), []);

  const apply = (next: string) => {
    clearTimeout(timer.current);
    if (next.trim() === (sent ?? value)) return;
    setSent(next.trim());
    onSearch(next);
  };
  const schedule = (next: string) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => apply(next), SEARCH_DELAY_MS);
  };

  return (
    <form
      role="search"
      className="relative w-full md:max-w-sm md:flex-1"
      onSubmit={event => {
        event.preventDefault();
        apply(draft);
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Search
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
      />
      <input
        id={id}
        type="search"
        value={draft}
        placeholder={placeholder ?? label}
        maxLength={100}
        autoComplete="off"
        className={cn(
          adminInputBaseClasses,
          'h-10 pl-9 pr-10 placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden'
        )}
        onChange={event => {
          setDraft(event.target.value);
          if (!composing.current) schedule(event.target.value);
        }}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={event => {
          composing.current = false;
          schedule(event.currentTarget.value);
        }}
        onKeyDown={event => {
          if (event.key === 'Escape' && draft) {
            event.preventDefault();
            setDraft('');
            apply('');
          }
        }}
      />
      {draft && (
        <button
          type="button"
          aria-label="검색어 지우기"
          className={cn(
            'absolute right-0 top-1/2 inline-flex size-10 -translate-y-1/2 md:right-1 md:size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground',
            focusRingClassName
          )}
          onClick={() => {
            setDraft('');
            apply('');
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </form>
  );
}

type FilterProps<Value extends string> = {
  legend: string;
  options: readonly { readonly value: Value; readonly label: string }[];
  value: Value;
  onChange: (value: Value) => void;
};

export function AdminListFilter<Value extends string>({ legend, options, value, onChange }: FilterProps<Value>) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{legend}</legend>
      <div className="flex flex-wrap gap-0.5 rounded-lg border border-border-strong bg-background p-0.75">
        {options.map(option => (
          <label
            key={option.value}
            className={cn(
              'inline-flex min-h-10 cursor-pointer items-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors motion-reduce:transition-none hover:text-foreground md:min-h-8',
              'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/60',
              option.value === value && 'bg-primary text-primary-foreground hover:text-primary-foreground'
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type SortProps<Value extends string> = {
  options: readonly { readonly value: Value; readonly label: string }[];
  value: Value;
  onChange: (value: Value) => void;
};

export function AdminListSortSelect<Value extends string>({ options, value, onChange }: SortProps<Value>) {
  const id = useId();
  return (
    <div className="flex items-center gap-2 md:ml-auto">
      <label htmlFor={id} className="shrink-0 text-sm text-muted-foreground">
        정렬
      </label>
      <select
        id={id}
        value={value}
        onChange={event => {
          const next = options.find(option => option.value === event.target.value);
          if (next) onChange(next.value);
        }}
        className={cn(adminInputBaseClasses, 'h-10 w-auto cursor-pointer bg-background pr-8')}
      >
        {options.map(option => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
