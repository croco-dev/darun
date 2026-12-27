'use client';

import { Button } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import { useRef } from 'react';
import { ExplorerHeading } from '../explorer/ExplorerHeading';
import { ExplorerShell } from '../explorer/ExplorerShell';
import { ResetFiltersButton, SearchField } from '../explorer/FilterControls';
import { ProductSearchSuggest } from '../product-search/ProductSearchSuggest';
import { AppCardGrid, AppCardGridSkeleton } from './AppCardGrid';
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
    suggestionStatus,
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
        hasFilters,
        hasAppliedFilters: hasFilters,
        onClearFilters,
        retry,
        pagination: props.pagination,
      }}
      hero={<ExplorerHeading title="앱" />}
      searchForm={
        <form onSubmit={onSearchSubmit} role="search" className="flex flex-col gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <SearchField
              id="app-search"
              label="앱 검색"
              inputRef={searchInputRef}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={hasSuggestions}
              aria-controls={hasSuggestions ? 'app-search-suggest-listbox' : undefined}
              value={searchInput}
              onChange={event => onSearchInputChange(event.currentTarget.value)}
              onFocus={onSearchInputFocus}
              placeholder="서비스 이름으로 검색"
              data-visual-search="apps"
              aria-describedby={query !== null ? 'app-search-status' : undefined}
            >
              <ProductSearchSuggest
                inputId="app-search"
                inputRef={searchInputRef}
                inputValue={searchInput}
                suggestions={suggestions}
                status={suggestionStatus}
                onSelect={onSuggestionSelect}
                onClose={onSuggestClose}
                onReopen={onSearchInputFocus}
              />
            </SearchField>
            <Button
              type="submit"
              variant="contained"
              color="primary"
              size="md"
              className="min-h-12 shrink-0 rounded-2xl motion-reduce:transform-none"
            >
              <span className="whitespace-nowrap">검색</span>
            </Button>
            {hasFilters && <ResetFiltersButton onClick={onClearFilters} />}
          </div>
          <p
            id="app-search-status"
            className={query !== null ? 'text-xs text-muted-foreground' : 'sr-only'}
            aria-live="polite"
          >
            {query !== null && !queryLengthError && !loading && !networkError
              ? `‘${query}’ 검색 결과 ${totalCount}개`
              : ''}
          </p>
        </form>
      }
      skeleton={<AppCardGridSkeleton />}
      grid={<AppCardGrid cards={cards} />}
      resourceName="앱"
      emptyTitle="아직 공개된 앱이 없어요."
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
