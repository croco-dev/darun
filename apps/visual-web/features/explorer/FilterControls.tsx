'use client';

import { ChevronDown, cn, focusRingClassName, Search, X } from '@darun/ui';
import type { InputHTMLAttributes, ReactNode, Ref } from 'react';

type Option = { value: string; label: string };

/** 16px text on phones keeps iOS Safari from zooming into the field on focus. */
export function SearchField({
  label,
  inputRef,
  children,
  className,
  ...inputProps
}: InputHTMLAttributes<HTMLInputElement> & {
  id: string;
  label: string;
  inputRef?: Ref<HTMLInputElement>;
  children?: ReactNode;
}) {
  return (
    <div className={cn('relative min-w-0 flex-1', className)}>
      <label htmlFor={inputProps.id} className="sr-only">
        {label}
      </label>
      <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-muted-foreground">
        <Search size={18} aria-hidden="true" />
      </span>
      <input
        ref={inputRef}
        type="search"
        autoComplete="off"
        enterKeyHint="search"
        {...inputProps}
        className="min-h-12 w-full rounded-2xl border border-input bg-background py-2.5 pr-4 pl-11 text-base text-foreground shadow-2xs transition-colors placeholder:text-muted-foreground hover:border-border-strong focus:border-border-strong focus:outline-none focus:ring-2 focus:ring-ring/60 sm:text-sm"
      />
      {children}
    </div>
  );
}

export function SegmentedFilter({
  label,
  value,
  options,
  allLabel = '전체',
  onChange,
}: {
  label: string;
  value: string | null;
  options: readonly Option[];
  allLabel?: string;
  onChange: (value: string) => void;
}) {
  const choices = [{ value: '', label: allLabel }, ...options];
  const current = value ?? '';
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-border bg-muted p-0.5"
    >
      {choices.map(choice => {
        const checked = choice.value === current;
        return (
          <button
            key={choice.value || 'all'}
            type="button"
            aria-pressed={checked}
            onClick={() => {
              if (!checked) onChange(choice.value);
            }}
            className={cn(
              'inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-colors',
              focusRingClassName,
              checked ? 'bg-background text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {choice.label}
          </button>
        );
      })}
    </div>
  );
}

export function SelectFilter({
  id,
  label,
  value,
  options,
  allLabel = '전체',
  onChange,
}: {
  id: string;
  label: string;
  value: string | null;
  options: readonly Option[];
  allLabel?: string;
  onChange: (value: string) => void;
}) {
  const active = value !== null && value !== '';
  return (
    <div
      className={cn(
        'relative inline-flex min-h-11 shrink-0 items-center rounded-xl border transition-colors focus-within:ring-2 focus-within:ring-ring/60',
        active ? 'border-foreground bg-background' : 'border-border bg-background hover:border-border-strong'
      )}
    >
      <label htmlFor={id} className="pointer-events-none pl-3 text-sm whitespace-nowrap text-muted-foreground">
        {label}
      </label>
      <select
        id={id}
        value={value ?? ''}
        onChange={event => onChange(event.currentTarget.value)}
        className="min-h-11 cursor-pointer appearance-none bg-transparent py-2 pr-8 pl-1.5 text-base font-semibold text-foreground focus:outline-none sm:text-sm"
      >
        <option value="">{allLabel}</option>
        {options.map(option => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 text-muted-foreground"
      />
    </div>
  );
}

export function TextFilter({
  id,
  label,
  value,
  invalid = false,
  onChange,
  ...inputProps
}: {
  id: string;
  label: string;
  value: string;
  invalid?: boolean;
  onChange: (value: string) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'value' | 'onChange'>) {
  return (
    <div
      className={cn(
        'relative inline-flex min-h-11 shrink-0 items-center rounded-xl border bg-background transition-colors focus-within:ring-2 focus-within:ring-ring/60',
        invalid ? 'border-destructive' : value ? 'border-foreground' : 'border-border hover:border-border-strong'
      )}
    >
      <label htmlFor={id} className="pl-3 text-sm whitespace-nowrap text-muted-foreground">
        {label}
      </label>
      <input
        {...inputProps}
        id={id}
        value={value}
        aria-invalid={invalid}
        onChange={event => onChange(event.currentTarget.value)}
        className="min-h-11 w-24 min-w-0 bg-transparent py-2 pr-3 pl-1.5 text-base font-semibold text-foreground placeholder:font-normal placeholder:text-muted-foreground focus:outline-none sm:text-sm"
      />
    </div>
  );
}

export function RemovableFilterChip({
  label,
  removeLabel,
  onRemove,
}: {
  label: string;
  removeLabel: string;
  onRemove: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={removeLabel}
      className={cn(
        'inline-flex min-h-11 max-w-56 shrink-0 items-center gap-1.5 rounded-xl border border-foreground bg-background px-3 text-sm font-semibold text-foreground hover:bg-muted',
        focusRingClassName
      )}
    >
      <span className="truncate">{label}</span>
      <X size={14} aria-hidden="true" className="shrink-0" />
    </button>
  );
}

export function ResetFiltersButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex min-h-11 shrink-0 items-center rounded-xl px-3 text-sm font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline',
        focusRingClassName
      )}
    >
      초기화
    </button>
  );
}

/** One scrollable row on phones so filters never push the results below the fold. */
export function FilterRow({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden">
      {children}
    </div>
  );
}
