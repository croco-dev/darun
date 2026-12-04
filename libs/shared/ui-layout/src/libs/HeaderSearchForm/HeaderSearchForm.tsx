'use client';

import { Search, X } from '@darun/ui';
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
      className="group order-last flex basis-full min-w-0 flex-1 min-h-[44px] items-center gap-2 rounded-xl border border-solid border-dark-150 bg-white px-3.5 py-2 shadow-button transition-all duration-200 ease-out focus-within:border-dark-900 focus-within:ring-2 focus-within:ring-dark-900/15 focus-within:shadow-button-hover motion-reduce:transition-none md:order-none md:basis-auto"
      onSubmit={onSubmit}
    >
      <Search
        size={18}
        className="shrink-0 text-muted-foreground transition-colors duration-200 group-focus-within:text-dark-900"
        aria-hidden="true"
      />
      <input
        aria-label={t('searchAriaLabel')}
        type="search"
        enterKeyHint="search"
        placeholder={t('searchPlaceholder')}
        ref={inputRef}
        className="w-full appearance-none border-none bg-transparent text-base tracking-tight text-foreground outline-none placeholder:text-muted-foreground focus-visible:outline-none sm:text-sm md:text-base [&::-webkit-search-cancel-button]:hidden"
        value={query}
        onChange={(e: ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
      />
      {query ? (
        <button
          type="button"
          onClick={() => setQuery('')}
          className="-my-2 -mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-all duration-150 hover:bg-surface-200 hover:text-dark-900 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-1 motion-reduce:transform-none"
          aria-label={t('clearSearch')}
        >
          <X size={14} aria-hidden="true" />
        </button>
      ) : (
        <kbd
          aria-hidden="true"
          className="hidden select-none items-center rounded-md border border-dark-150/90 bg-surface-100 px-1.5 py-0.5 text-2xs font-semibold text-dark-500 font-mono tabular-nums shadow-2xs sm:inline-flex"
        >
          {shortcutText}
        </kbd>
      )}
    </form>
  );
});
