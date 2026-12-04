'use client';

import { Button } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import { useRef } from 'react';
import { ExplorerShell } from '../explorer/ExplorerShell';
import { GalleryCard, GalleryGrid, GalleryGridSkeleton, MetaSeparator } from '../gallery/GalleryCard';
import { visualContainerClassName } from '../layout/visualContainer';
import { ProductSearchSuggest } from '../product-search/ProductSearchSuggest';
import { VisualSaveButton } from '../saves/VisualSaveButton';
import { VISUAL_PLATFORM_LABELS, VISUAL_PLATFORM_OPTIONS, VISUAL_FLOW_TYPE_OPTIONS } from './flowClassifications';
import { FlowExplorerState, FlowCard, useFlowExplorer } from './useFlowExplorer';

function FlowCardGrid({ cards }: { cards: FlowCard[] }) {
  return (
    <GalleryGrid>
      {cards.map(card => (
        <GalleryCard
          key={card.id}
          href={`/flows/${encodeURIComponent(card.id)}`}
          imageUrl={card.coverImageUrl}
          imageAlt={card.coverImageAlt || (card.title ? `${card.title} 플로우 첫 화면` : '플로우 첫 화면')}
          title={card.title}
          meta={
            <>
              {card.product.logoUrl && (
                <img
                  key={card.product.logoUrl}
                  src={card.product.logoUrl}
                  alt={`${card.product.name} 로고`}
                  loading="lazy"
                  onError={event => {
                    event.currentTarget.style.display = 'none';
                  }}
                  className="h-4 w-4 shrink-0 rounded border border-border bg-background object-contain"
                />
              )}
              <span className="truncate">{card.product.name}</span>
              <MetaSeparator />
              <span className="shrink-0">{VISUAL_PLATFORM_LABELS[card.platform] ?? card.platform}</span>
              <MetaSeparator />
              <span className="shrink-0 tabular-nums">{card.stepCount}단계</span>
            </>
          }
          action={<VisualSaveButton kind="flow" id={card.id} enabled appearance="card" />}
        />
      ))}
    </GalleryGrid>
  );
}

const View = (props: FlowExplorerState) => {
  const {
    cards,
    searchInput,
    platform,
    flowType,
    product,
    onSearchInputChange,
    onSearchSubmit,
    onPlatformChange,
    onFlowTypeChange,
    onProductClear,
    suggestions,
    isSearchingSuggestions,
    onSuggestionSelect,
    onSuggestClose,
    onSearchInputFocus,
  } = props;
  const searchInputRef = useRef<HTMLInputElement>(null);
  const hasSuggestions = suggestions.length > 0;
  const hasFilters = searchInput.trim().length > 0 || platform !== null || flowType !== null || product !== null;

  return (
    <div className="w-full py-5 md:py-8">
      <div className={visualContainerClassName('flex flex-col gap-5')}>
        <ExplorerShell
          state={{ ...props, hasFilters }}
          hero={<h1 className="sr-only">플로우 탐색</h1>}
          searchForm={
            <form onSubmit={onSearchSubmit} role="search" className="flex flex-col gap-2 lg:flex-row lg:items-center">
              <div className="relative min-w-0 w-full lg:flex-1">
                <label htmlFor="flow-search" className="sr-only">
                  플로 검색
                </label>
                <input
                  ref={searchInputRef}
                  id="flow-search"
                  type="search"
                  autoComplete="off"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={hasSuggestions}
                  aria-controls={hasSuggestions ? 'flow-search-suggest-listbox' : undefined}
                  value={searchInput}
                  onChange={event => onSearchInputChange(event.currentTarget.value)}
                  onFocus={onSearchInputFocus}
                  placeholder="앱, 플로 검색"
                  data-visual-search="flows"
                  className="min-h-11 w-full rounded-xl border border-dark-150 bg-white px-3.5 py-2.5 text-sm text-dark-900 placeholder:text-dark-400 focus:outline-none focus:ring-2 focus:ring-dark-900/60"
                />
                <ProductSearchSuggest
                  inputId="flow-search"
                  inputRef={searchInputRef}
                  inputValue={searchInput}
                  suggestions={suggestions}
                  isSearching={isSearchingSuggestions}
                  onSelect={onSuggestionSelect}
                  onClose={onSuggestClose}
                />
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <label htmlFor="flow-platform" className="sr-only">
                  플랫폼
                </label>
                <select
                  id="flow-platform"
                  value={platform ?? ''}
                  onChange={event => onPlatformChange(event.currentTarget.value)}
                  className="min-h-11 min-w-0 max-w-full cursor-pointer rounded-lg border border-dark-150 bg-white px-3 py-2 text-sm text-dark-900 focus:outline-none focus:ring-2 focus:ring-dark-900/60"
                >
                  <option value="">전체 플랫폼</option>
                  {VISUAL_PLATFORM_OPTIONS.map(option => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <label htmlFor="flow-type" className="sr-only">
                  플로 유형
                </label>
                <select
                  id="flow-type"
                  value={flowType ?? ''}
                  onChange={event => onFlowTypeChange(event.currentTarget.value)}
                  className="min-h-11 min-w-0 max-w-full cursor-pointer rounded-lg border border-dark-150 bg-white px-3 py-2 text-sm text-dark-900 focus:outline-none focus:ring-2 focus:ring-dark-900/60"
                >
                  <option value="">전체 유형</option>
                  {VISUAL_FLOW_TYPE_OPTIONS.map(option => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <Button
                  type="submit"
                  variant="contained"
                  color="primary"
                  size="md"
                  className="min-h-11 shrink-0 active:scale-[0.98] motion-reduce:transform-none"
                >
                  <span className="whitespace-nowrap">검색</span>
                </Button>
                {product !== null && (
                  <Button
                    type="button"
                    variant="shadow"
                    color="primary"
                    size="sm"
                    onClick={() => onProductClear()}
                    className="min-h-11 shrink-0 active:scale-[0.98] motion-reduce:transform-none"
                  >
                    <span className="max-w-48 truncate">{product}</span>
                    <span aria-hidden="true" className="ml-1 font-bold">
                      ×
                    </span>
                    <span className="sr-only">서비스 필터 해제</span>
                  </Button>
                )}
                {hasFilters && (
                  <button
                    type="button"
                    onClick={props.onClearFilters}
                    className="min-h-11 px-2 text-xs text-dark-600 underline underline-offset-4"
                  >
                    초기화
                  </button>
                )}
              </div>
            </form>
          }
          skeleton={<GalleryGridSkeleton />}
          grid={<FlowCardGrid cards={cards} />}
          resourceName="플로"
          unitName="개의 플로"
        />
      </div>
    </div>
  );
};

export const FlowExplorer = bind<{}, FlowExplorerState>(() => useFlowExplorer(), View, {
  displayName: 'FlowExplorer',
});
