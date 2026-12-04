'use client';

import { Button } from '@darun/ui';
import { useNavigate, useSearchParams } from '@darun/utils-router';
import { useEffect, useRef, useState } from 'react';
import { AppCardGrid, AppCardGridSkeleton } from '../apps/AppCardGrid';
import { CatalogPagination } from '../apps/CatalogPagination';
import { ExplorerShell } from '../explorer/ExplorerShell';
import type { ExplorerSearchDraft } from '../explorer/useExplorerQuery';
import {
  buildExplorerUrl,
  readExplorerProductParam,
  readExplorerQueryParam,
  type ExplorerFilters,
} from '../explorer/useExplorerQuery';
import { GalleryCard, GalleryGrid, GalleryGridSkeleton } from '../gallery/GalleryCard';
import { ProductSearchSuggest } from '../product-search/ProductSearchSuggest';
import { useProductSearchSuggest, type ProductSuggestion } from '../product-search/useProductSearchSuggest';
import { VisualSaveButton } from '../saves/VisualSaveButton';
import {
  screenshotResultCardId,
  screenshotResultListHref,
  screenshotResultParams,
  useScreenshotResultLink,
  type ResultPage,
} from './screenshotResultContext';
import { groupScreenshotCatalog, useScreenshotCatalog } from './useScreenshotCatalog';
import { type ScreenshotCard, type ScreenshotExplorerState, useScreenshotExplorer } from './useScreenshotExplorer';
import {
  VISUAL_PLATFORM_OPTIONS,
  VISUAL_SCREEN_TYPE_OPTIONS,
  VISUAL_UI_ELEMENT_LABELS,
  VISUAL_UI_ELEMENT_OPTIONS,
  isVisualPlatformValue,
  isVisualScreenTypeValue,
  isVisualUiElementValue,
  type VisualUiElementValue,
} from './visualClassifications';

const UI_ELEMENT_GLOSSARY: Partial<Record<VisualUiElementValue, { definition: string; distinction: string }>> = {
  BOTTOM_SHEET: {
    definition: '화면 아래쪽에 붙어 선택지나 보충 정보를 보여주는 패널이에요.',
    distinction: '바텀시트는 패널이 놓이는 위치를 말해요. 뒤 화면의 조작을 막는 모달 방식으로도 열 수 있어요.',
  },
  MODAL: {
    definition: '닫기 전까지 뒤 화면을 조작할 수 없게 해, 확인이나 입력에 집중하게 하는 창이에요.',
    distinction: '모달은 뒤 화면을 조작할 수 있는지로 구분해요. 바텀시트처럼 화면 아래쪽에 나타나는 형태도 있어요.',
  },
  STEPPER: {
    definition: '가입이나 결제처럼 여러 단계가 있는 작업에서 지금 어느 단계에 있는지 보여줘요.',
    distinction: '진행률 표시가 완료한 정도를 보여준다면, 스테퍼는 각 단계와 순서를 보여줘요.',
  },
};

function ScreenshotGalleryCard({ card, resultPage }: { card: ScreenshotCard; resultPage?: ResultPage }) {
  const title = card.title || card.imageAlt || `${card.product.name} 화면`;
  const detailLink = useScreenshotResultLink(`/screenshots/${encodeURIComponent(card.id)}`, resultPage, {
    onOpen: () => {
      if (!resultPage) return;
      const listHref = screenshotResultListHref(resultPage.search, card.id);
      window.history.replaceState(window.history.state, '', listHref);
    },
  });
  return (
    <GalleryCard
      href={{ ...detailLink, id: resultPage ? screenshotResultCardId(card.id) : undefined }}
      imageUrl={card.imageUrl}
      imageAlt={card.imageAlt || title}
      title={title}
      meta={<span className="truncate">{card.product.name}</span>}
      action={<VisualSaveButton kind="screenshot" id={card.id} enabled appearance="card" />}
    />
  );
}

function View(
  props: ScreenshotExplorerState & { catalogMode?: boolean; resultPage?: ResultPage; restoreId?: string | null }
) {
  const { cards, searchInput, platform, screenType, element, product, catalogMode, restoreId } = props;
  const searchInputRef = useRef<HTMLInputElement>(null);
  const restoredCard = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!restoreId) {
      restoredCard.current = null;
      return;
    }
    const card = document.getElementById(screenshotResultCardId(restoreId));
    if (!card || restoredCard.current === card) return;
    restoredCard.current = card;
    if (document.activeElement !== document.body) return;
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: 'center' });
  }, [cards, restoreId]);

  const groups = catalogMode ? groupScreenshotCatalog(cards) : [];
  const glossaryEntry = element ? UI_ELEMENT_GLOSSARY[element] : undefined;
  const hasSuggestions = props.suggestions.length > 0;
  const hasFilters = !!(searchInput.trim() || platform || screenType || element || product);
  return (
    <ExplorerShell
      hero={<h1 className="sr-only">화면 탐색</h1>}
      state={{
        ...props,
        totalCount: props.totalCount,
        hasNextPage: props.pagination ? false : props.hasNextPage,
        hasFilters,
      }}
      searchForm={
        <form onSubmit={props.onSearchSubmit} role="search" className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="relative min-w-0 basis-full md:basis-56 md:flex-1">
            <label htmlFor="screenshot-search" className="sr-only">
              스크린샷 검색
            </label>
            <input
              ref={searchInputRef}
              id="screenshot-search"
              type="search"
              autoComplete="off"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={hasSuggestions}
              aria-controls={hasSuggestions ? 'screenshot-search-suggest-listbox' : undefined}
              value={searchInput}
              onChange={event => props.onSearchInputChange(event.currentTarget.value)}
              onFocus={props.onSearchInputFocus}
              placeholder="앱, 화면 검색"
              data-visual-search="screenshots"
              className="min-h-11 w-full rounded-lg border border-dark-150 bg-white px-3 text-sm text-dark-900 placeholder:text-dark-400 focus:outline-none focus:ring-2 focus:ring-dark-900/60"
            />
            <ProductSearchSuggest
              inputId="screenshot-search"
              inputRef={searchInputRef}
              inputValue={searchInput}
              suggestions={props.suggestions}
              isSearching={props.isSearchingSuggestions}
              onSelect={props.onSuggestionSelect}
              onClose={props.onSuggestClose}
            />
          </div>
          {[
            {
              id: 'platform',
              label: '플랫폼',
              value: platform,
              options: VISUAL_PLATFORM_OPTIONS,
              change: props.onPlatformChange,
            },
            {
              id: 'screen-type',
              label: '화면 유형',
              value: screenType,
              options: VISUAL_SCREEN_TYPE_OPTIONS,
              change: props.onScreenTypeChange,
            },
            {
              id: 'element',
              label: 'UI 요소',
              value: element,
              options: VISUAL_UI_ELEMENT_OPTIONS,
              change: props.onElementChange,
            },
          ].map(filter => (
            <select
              key={filter.id}
              id={`screenshot-${filter.id}`}
              aria-label={filter.label}
              value={filter.value ?? ''}
              onChange={event => filter.change(event.currentTarget.value)}
              className="min-h-11 min-w-0 max-w-full flex-1 cursor-pointer rounded-lg border border-dark-150 bg-white px-2 text-sm text-dark-900 focus:outline-none focus:ring-2 focus:ring-dark-900/60 sm:flex-none"
            >
              <option value="">{filter.label}</option>
              {filter.options.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          ))}
          <Button type="submit" variant="contained" color="primary" size="md" className="min-h-11 shrink-0">
            검색
          </Button>
          {product && (
            <button
              type="button"
              onClick={props.onProductClear}
              className="min-h-11 max-w-full truncate rounded-lg bg-surface-100 px-3 text-sm text-dark-700"
              aria-label={`${product} 서비스 필터 해제`}
            >
              {product} ×
            </button>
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
        </form>
      }
      filterDescription={
        element &&
        glossaryEntry && (
          <section
            aria-labelledby="screenshot-element-heading"
            className="space-y-1 rounded-xl border border-border px-4 py-3 text-sm leading-6"
          >
            <h2 id="screenshot-element-heading" className="font-semibold text-foreground">
              {VISUAL_UI_ELEMENT_LABELS[element]}
            </h2>
            <p className="text-foreground">{glossaryEntry.definition}</p>
            <p className="text-muted-foreground">{glossaryEntry.distinction}</p>
          </section>
        )
      }
      skeleton={catalogMode ? <AppCardGridSkeleton /> : <GalleryGridSkeleton />}
      grid={
        catalogMode ? (
          <AppCardGrid
            cards={groups.map(({ product: app, screenshots }) => ({
              id: app.id,
              name: app.name,
              slug: app.slug,
              logoUrl: app.logoUrl,
              screenshotCount: app.screenshotCount ?? screenshots.length,
              screenshots: screenshots.slice(0, 3),
            }))}
          />
        ) : (
          <GalleryGrid>
            {cards.map(card => (
              <ScreenshotGalleryCard key={card.id} card={card} resultPage={props.resultPage} />
            ))}
          </GalleryGrid>
        )
      }
      children={
        props.pagination ? (
          <CatalogPagination
            {...props.pagination}
            loading={props.loading}
            networkError={props.networkError}
            queryLengthError={props.queryLengthError}
          />
        ) : undefined
      }
      resourceName={catalogMode ? '앱' : '스크린샷'}
      unitName={catalogMode ? '개의 앱' : '개의 화면'}
    />
  );
}

const EMPTY_FILTERS: ExplorerFilters = {
  query: null,
  platform: null,
  secondary: null,
  product: null,
};

function CatalogExplorer({ searchDraft }: { searchDraft: ExplorerSearchDraft }) {
  const navigate = useNavigate();
  const catalog = useScreenshotCatalog();
  const { cards, loading, networkError, retry } = catalog;
  const params = new URLSearchParams();
  if (catalog.endCursor) params.set('after', catalog.endCursor);
  const { suggestions, isSearching, clearSuggestions, suggest } = useProductSearchSuggest();
  const { searchInput, setSearchInput } = searchDraft;
  const navigateFilter = (next: Parameters<typeof buildExplorerUrl>[3]) =>
    navigate(
      buildExplorerUrl('/', EMPTY_FILTERS, 'screenType', {
        ...next,
      })
    );
  const clear = () => {
    setSearchInput('');
    clearSuggestions();
    navigate('/');
  };
  const onSuggestionSelect = (selected: ProductSuggestion) => {
    clearSuggestions();
    setSearchInput('');
    navigateFilter({ q: null, product: selected.slug });
  };
  return (
    <View
      catalogMode
      cards={cards}
      loading={loading}
      networkError={networkError}
      retry={retry}
      error={undefined}
      queryLengthError={false}
      totalCount={catalog.totalCount}
      pagination={{
        firstHref: '/',
        nextHref: catalog.hasNextPage && catalog.endCursor ? `/?${params}` : null,
        isFirstPage: catalog.isFirstPage,
      }}
      hasNextPage={false}
      loadingMore={false}
      loadMoreError={false}
      searchInput={searchInput}
      platform={null}
      secondary={null}
      product={null}
      query={null}
      screenType={null}
      element={null}
      onSearchInputChange={value => {
        setSearchInput(value);
        suggest(value);
      }}
      onSearchSubmit={event => {
        event.preventDefault();
        clearSuggestions();
        navigateFilter({ q: searchInput.trim() || null });
      }}
      onPlatformChange={value => navigateFilter({ platform: value || null })}
      onSecondaryChange={value => navigateFilter({ secondary: value || null })}
      onScreenTypeChange={value => navigateFilter({ secondary: value || null })}
      onElementChange={value => navigateFilter({ element: value || null })}
      onClearFilters={clear}
      onProductClear={clear}
      onLoadMore={retry}
      suggestions={suggestions}
      isSearchingSuggestions={isSearching}
      onSuggestionSelect={onSuggestionSelect}
      onSuggestClose={clearSuggestions}
      onSearchInputFocus={() => {
        if (searchInput.trim()) suggest(searchInput);
      }}
    />
  );
}

function FilteredExplorer({ searchDraft }: { searchDraft: ExplorerSearchDraft }) {
  const state = useScreenshotExplorer(searchDraft);
  const source = useSearchParams();
  const resultPage = {
    search: screenshotResultParams(source).toString(),
    ids: state.cards.map(card => card.id),
    totalCount: state.totalCount,
    nextId: state.nextId,
  };
  const nextHref = state.pagination?.nextHref;
  return (
    <View
      {...state}
      pagination={
        state.pagination && {
          ...state.pagination,
          nextHref: nextHref
            ? screenshotResultListHref(screenshotResultParams(new URLSearchParams(nextHref.slice(2))).toString())
            : null,
        }
      }
      resultPage={resultPage}
      restoreId={source.get('focus')}
    />
  );
}

export function ScreenshotExplorer() {
  const searchParams = useSearchParams();
  const query = readExplorerQueryParam(searchParams);
  const [searchInput, setSearchInput] = useState(query ?? '');
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Only submitted URL queries replace a draft.
    setSearchInput(query ?? '');
  }, [query]);
  const searchDraft = { searchInput, setSearchInput };
  const filtered =
    readExplorerQueryParam(searchParams) !== null ||
    readExplorerProductParam(searchParams) !== null ||
    isVisualPlatformValue(searchParams.get('platform')) ||
    isVisualScreenTypeValue(searchParams.get('screenType')) ||
    isVisualUiElementValue(searchParams.get('element'));
  return filtered ? <FilteredExplorer searchDraft={searchDraft} /> : <CatalogExplorer searchDraft={searchDraft} />;
}
