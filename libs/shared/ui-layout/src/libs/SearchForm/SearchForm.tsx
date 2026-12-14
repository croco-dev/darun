'use client';

import { Search } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import { ChangeEvent, Suspense } from 'react';
import { useHeaderSearchForm } from '../HeaderSearchForm/useHeaderSearchForm';

const formClassName =
  'group flex min-h-14 w-full max-w-2xl items-center gap-3 rounded-2xl border border-input bg-background px-4 py-3 shadow-card transition-colors duration-150 hover:border-border-strong focus-within:border-foreground focus-within:ring-2 focus-within:ring-ring/15 motion-reduce:transition-none';

// The page search box shares the header's submit behavior; only the header owns the ⌘K shortcut.
const SearchFormContent = bind(useHeaderSearchForm, ({ query, setQuery, onSubmit }) => {
  const t = useTranslations('Layout');

  return (
    <form role="search" aria-label={t('pageSearch.label')} className={formClassName} onSubmit={onSubmit}>
      <Search
        size={20}
        aria-hidden="true"
        className="shrink-0 text-muted-foreground transition-colors duration-200 group-focus-within:text-foreground"
      />
      <input
        aria-label={t('header.searchAriaLabel')}
        type="search"
        enterKeyHint="search"
        placeholder={t('header.searchPlaceholder')}
        className="w-full appearance-none border-none bg-transparent text-base tracking-tight text-foreground outline-none placeholder:text-muted-foreground focus-visible:outline-none sm:text-lg [&::-webkit-search-cancel-button]:hidden"
        value={query}
        onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)}
      />
    </form>
  );
});

export function SearchForm() {
  return (
    <Suspense fallback={<div aria-hidden="true" className={formClassName} />}>
      <SearchFormContent />
    </Suspense>
  );
}
