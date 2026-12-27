'use client';

import { Button } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import { useRef } from 'react';
import { BrowseScreensButton } from '../explorer/BrowseScreensButton';
import { ExplorerHeading } from '../explorer/ExplorerHeading';
import { ExplorerShell } from '../explorer/ExplorerShell';
import {
  RemovableFilterChip,
  ResetFiltersButton,
  SearchField,
  SegmentedFilter,
  SelectFilter,
} from '../explorer/FilterControls';
import { GalleryCard, GalleryGrid, GalleryGridSkeleton, MetaSeparator } from '../gallery/GalleryCard';
import { visualContainerClassName } from '../layout/visualContainer';
import { ProductSearchSuggest } from '../product-search/ProductSearchSuggest';
import { VisualSaveButton } from '../saves/VisualSaveButton';
import {
  VISUAL_PLATFORM_LABELS,
  VISUAL_PLATFORM_OPTIONS,
  VISUAL_FLOW_TYPE_OPTIONS,
  VISUAL_SCREEN_TYPE_OPTIONS,
} from './flowClassifications';
import { FlowExplorerState, FlowCard, useFlowExplorer } from './useFlowExplorer';

function flowHref(card: FlowCard, transition: boolean) {
  const path = `/flows/${encodeURIComponent(card.id)}`;
  if (!card.matchedStep) return path;
  return `${path}?step=${card.matchedStep}${transition ? '&study=1' : ''}`;
}

function FlowCardGrid({ cards, transition }: Readonly<{ cards: FlowCard[]; transition: boolean }>) {
  return (
    <GalleryGrid>
      {cards.map(card => (
        <GalleryCard
          key={card.id}
          href={flowHref(card, transition)}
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
              <span className="shrink-0 tabular-nums">
                {card.matchedStep ? `${card.matchedStep}단계 일치` : `${card.stepCount}단계`}
              </span>
            </>
          }
          action={<VisualSaveButton kind="flow" id={card.id} name={card.title} enabled appearance="card" />}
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
    suggestionStatus,
    onSuggestionSelect,
    onSuggestClose,
    onSearchInputFocus,
  } = props;
  const searchInputRef = useRef<HTMLInputElement>(null);
  const hasSuggestions = suggestions.length > 0;
  const transition = Boolean(props.fromScreenType && props.toScreenType);
  const hasFilters = Boolean(
    searchInput.trim() || platform || flowType || product || props.fromScreenType || props.toScreenType
  );
  const hasAppliedFilters = Boolean(props.query || platform || flowType || product || transition);
  // Searching and filtering cannot find anything until the first flow is published.
  const noFlowsPublished = !props.loading && !props.error && props.totalCount === 0 && !hasAppliedFilters;

  const productName = product ? (cards.find(card => card.product.slug === product)?.product.name ?? product) : null;

  return (
    <div className="w-full py-5 md:py-8">
      <div className={visualContainerClassName()}>
        <ExplorerShell
          state={{
            ...props,
            hasFilters,
            hasAppliedFilters,
          }}
          hero={
            <ExplorerHeading
              title="플로우"
              description="가입, 결제, 검색처럼 한 가지 일을 끝내는 화면 흐름을 단계별로 보세요."
            />
          }
          searchForm={
            !noFlowsPublished && (
              <form onSubmit={onSearchSubmit} role="search" className="flex min-w-0 flex-col gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <SearchField
                    id="flow-search"
                    label="플로우 검색"
                    inputRef={searchInputRef}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={hasSuggestions}
                    aria-controls={hasSuggestions ? 'flow-search-suggest-listbox' : undefined}
                    value={searchInput}
                    onChange={event => onSearchInputChange(event.currentTarget.value)}
                    onFocus={onSearchInputFocus}
                    placeholder="앱 이름이나 플로우로 검색"
                    data-visual-search="flows"
                  >
                    <ProductSearchSuggest
                      inputId="flow-search"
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
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <SegmentedFilter
                    label="플랫폼"
                    value={platform}
                    options={VISUAL_PLATFORM_OPTIONS}
                    onChange={onPlatformChange}
                  />
                  <SelectFilter
                    id="flow-type"
                    label="플로우 유형"
                    value={flowType}
                    options={VISUAL_FLOW_TYPE_OPTIONS}
                    onChange={onFlowTypeChange}
                  />
                  <SelectFilter
                    id="from-screen"
                    label="출발 화면"
                    value={props.fromScreenType ?? null}
                    options={VISUAL_SCREEN_TYPE_OPTIONS}
                    onChange={props.onFromScreenTypeChange}
                  />
                  <SelectFilter
                    id="to-screen"
                    label="도착 화면"
                    value={props.toScreenType ?? null}
                    options={VISUAL_SCREEN_TYPE_OPTIONS}
                    onChange={props.onToScreenTypeChange}
                  />
                  {product !== null && productName && (
                    <RemovableFilterChip
                      label={productName}
                      removeLabel={`${productName} 서비스 필터 해제`}
                      onRemove={onProductClear}
                    />
                  )}
                  {hasFilters && <ResetFiltersButton onClick={props.onClearFilters} />}
                </div>
                {!transition && (props.fromScreenType || props.toScreenType) && (
                  <output className="text-sm text-muted-foreground">
                    {props.fromScreenType ? '도착' : '출발'} 화면도 선택하면 두 화면이 바로 이어지는 플로우만 보여
                    드려요.
                  </output>
                )}
              </form>
            )
          }
          skeleton={<GalleryGridSkeleton />}
          grid={<FlowCardGrid cards={cards} transition={transition} />}
          resourceName="플로우"
          unitName="개의 플로우"
          emptyTitle="아직 공개된 플로우가 없어요."
          emptyActions={hasAppliedFilters ? undefined : <BrowseScreensButton />}
        />
      </div>
    </div>
  );
};

export const FlowExplorer = bind<{}, FlowExplorerState>(() => useFlowExplorer(), View, {
  displayName: 'FlowExplorer',
});
