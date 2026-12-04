'use client';

import { Button } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import { useRef } from 'react';
import { ExplorerShell } from '../explorer/ExplorerShell';
import { ProductSearchSuggest } from '../product-search/ProductSearchSuggest';
import { AppCardGrid, AppCardGridSkeleton } from './AppCardGrid';
import { CatalogPagination } from './CatalogPagination';
import { AppExplorerState, useAppExplorer } from './useAppExplorer';

const View = (props: AppExplorerState) => {
  const {
    loading,
    networkError,
    queryLengthError,
    cards,
    searchInput,
    query,
    totalCount,
    hasFilters,
    onSearchInputChange,
    onSearchSubmit,
    onClearFilters,
    retry,
    suggestions,
    isSearchingSuggestions,
    onSuggestionSelect,
    onSuggestClose,
    onSearchInputFocus,
  } = props;
  const searchInputRef = useRef<HTMLInputElement>(null);
  const hasSuggestions = suggestions.length > 0;

  return (
    <ExplorerShell
      state={{
        loading,
        queryLengthError,
        networkError,
        cards,
        totalCount,
        hasNextPage: false,
        loadingMore: false,
        loadMoreError: false,
        hasFilters,
        onClearFilters,
        onLoadMore: () => {},
        retry,
      }}
      hero={<h1 className="sr-only">앱</h1>}
      searchForm={
        <form onSubmit={onSearchSubmit} role="search" className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <label htmlFor="app-search" className="sr-only">
                앱 검색
              </label>
              <input
                ref={searchInputRef}
                id="app-search"
                type="search"
                autoComplete="off"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={hasSuggestions}
                aria-controls={hasSuggestions ? 'app-search-suggest-listbox' : undefined}
                value={searchInput}
                onChange={event => onSearchInputChange(event.currentTarget.value)}
                onFocus={onSearchInputFocus}
                placeholder="서비스명으로 검색"
                data-visual-search="apps"
                aria-describedby={query !== null ? 'app-search-status' : undefined}
                className="min-h-11 w-full rounded-lg border border-dark-150 bg-white px-3 py-2 text-sm text-dark-900 placeholder:text-dark-400 focus:outline-none focus:ring-2 focus:ring-dark-900/60"
              />
              <ProductSearchSuggest
                inputId="app-search"
                inputRef={searchInputRef}
                inputValue={searchInput}
                suggestions={suggestions}
                isSearching={isSearchingSuggestions}
                onSelect={onSuggestionSelect}
                onClose={onSuggestClose}
              />
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="submit"
                variant="contained"
                color="primary"
                size="md"
                className="min-h-11 shrink-0 active:scale-[0.98] motion-reduce:transform-none"
              >
                <span className="whitespace-nowrap">검색</span>
              </Button>
              {hasFilters && (
                <Button
                  type="button"
                  variant="text"
                  color="primary"
                  size="md"
                  onClick={onClearFilters}
                  className="min-h-11 shrink-0 active:scale-[0.98] motion-reduce:transform-none"
                >
                  <span className="whitespace-nowrap">초기화</span>
                </Button>
              )}
            </div>
          </div>
          <p id="app-search-status" className={query !== null ? 'text-xs text-dark-600' : 'sr-only'} aria-live="polite">
            {query !== null && !queryLengthError && !loading && !networkError
              ? `‘${query}’ 검색 결과 ${totalCount}개`
              : ''}
          </p>
        </form>
      }
      skeleton={<AppCardGridSkeleton />}
      grid={<AppCardGrid cards={cards} />}
      children={
        <CatalogPagination
          {...props.pagination}
          loading={loading}
          networkError={networkError}
          queryLengthError={queryLengthError}
        />
      }
      resourceName="앱"
      unitName="개의 앱"
    />
  );
};

const BoundAppExplorer = bind<{}, AppExplorerState>(() => useAppExplorer(), View, {
  displayName: 'AppExplorer',
});

export function AppExplorer() {
  return <BoundAppExplorer />;
}
