'use client';

import { focusRingClassName, Search, X } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import { ChangeEvent, useEffect, useRef, useSyncExternalStore } from 'react';
import { useHeaderSearchForm } from './useHeaderSearchForm';

const subscribePlatform = () => () => {};
const getPlatformSnapshot = () => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'mac';
  }
  return /(Mac|iPhone|iPod|iPad)/i.test(navigator.platform || navigator.userAgent) ? 'mac' : 'other';
};
const getServerPlatformSnapshot = () => 'mac';

export const HeaderSearchForm = bind(useHeaderSearchForm, ({ query, setQuery, onSubmit }) => {
  const t = useTranslations('Layout.header');
  const inputRef = useRef<HTMLInputElement>(null);
  const platform = useSyncExternalStore(subscribePlatform, getPlatformSnapshot, getServerPlatformSnapshot);
  const shortcutText = platform === 'mac' ? '⌘K' : 'Ctrl K';

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <form
      role="search"
      aria-label={t('searchAriaLabel')}
      className="group relative order-last flex basis-full min-w-0 flex-1 min-h-11 items-center rounded-xl border border-solid border-input bg-background transition-colors duration-150 hover:border-border-strong focus-within:border-foreground focus-within:ring-2 focus-within:ring-ring/15 motion-reduce:transition-none md:order-none md:basis-auto"
      onSubmit={onSubmit}
    >
      <Search
        size={18}
        className="pointer-events-none absolute left-3.5 text-muted-foreground transition-colors duration-200 group-focus-within:text-foreground"
        aria-hidden="true"
      />
      <input
        aria-label={t('searchAriaLabel')}
        type="search"
        enterKeyHint="search"
        placeholder={t('searchPlaceholder')}
        ref={inputRef}
        className="w-full min-w-0 self-stretch appearance-none rounded-xl border-none bg-transparent pr-3 pl-10 text-base tracking-tight text-foreground outline-none placeholder:text-muted-foreground focus-visible:outline-none sm:text-sm md:text-base [&::-webkit-search-cancel-button]:hidden"
        value={query}
        onChange={(e: ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
      />
      {query ? (
        <button
          type="button"
          onClick={() => {
            setQuery('');
            inputRef.current?.focus();
          }}
          className={`${focusRingClassName} mr-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground motion-reduce:transition-none`}
          aria-label={t('clearSearch')}
        >
          <X size={14} aria-hidden="true" />
        </button>
      ) : (
        <kbd
          aria-hidden="true"
          className="pointer-events-none absolute right-3.5 hidden select-none items-center rounded border border-border px-1.5 py-0.5 font-sans text-2xs font-medium text-muted-foreground tabular-nums sm:inline-flex"
        >
          {shortcutText}
        </kbd>
      )}
    </form>
  );
});
