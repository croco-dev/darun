'use client';

import { Button } from '@darun/ui';
import { Link, useSearchParams } from '@darun/utils-router';
import { useEffect, useRef } from 'react';
import { ExplorerHeading } from '../explorer/ExplorerHeading';
import { ExplorerShell } from '../explorer/ExplorerShell';
import {
  FilterRow,
  RemovableFilterChip,
  ResetFiltersButton,
  SearchField,
  SegmentedFilter,
  SelectFilter,
} from '../explorer/FilterControls';
import { buildExplorerUrl, type ExplorerFilters } from '../explorer/useExplorerQuery';
import { CAPTURE_PERIOD_OPTIONS, SCREEN_LANGUAGE_OPTIONS } from '../explorer/visualTaxonomy';
import { GalleryCard, GalleryGrid, GalleryGridSkeleton, MetaSeparator } from '../gallery/GalleryCard';
import { ProductSearchSuggest } from '../product-search/ProductSearchSuggest';
import { VisualSaveButton } from '../saves/VisualSaveButton';
import { availableFilterOptions, useScreenshotFilterCounts } from './screenshotFilterAvailability';
import {
  screenshotResultCardId,
  screenshotResultListHref,
  screenshotResultParams,
  useScreenshotResultLink,
  type ResultPage,
} from './screenshotResultContext';
import {
  readCapturePeriod,
  type ScreenshotCard,
  type ScreenshotExplorerState,
  useScreenshotExplorer,
} from './useScreenshotExplorer';
import {
  VISUAL_PLATFORM_OPTIONS,
  VISUAL_SCREEN_TYPE_OPTIONS,
  VISUAL_UI_ELEMENT_LABELS,
  VISUAL_UI_ELEMENT_OPTIONS,
  type VisualUiElementValue,
} from './visualClassifications';

const UI_ELEMENT_GLOSSARY: Partial<Record<VisualUiElementValue, string>> = {
  BOTTOM_SHEET: '화면 아래쪽에 붙어 선택지나 보충 정보를 보여주는 패널이에요.',
  MODAL: '닫기 전까지 뒤 화면을 조작할 수 없게 해, 확인이나 입력에 집중하게 하는 창이에요.',
  STEPPER: '가입이나 결제처럼 여러 단계가 있는 작업에서 지금 어느 단계에 있는지 보여줘요.',
};

const RELAXATION_FILTERS = {
  QUERY: { param: 'q', label: '검색어' },
  PLATFORM: { param: 'platform', label: '플랫폼' },
  SCREEN_TYPE: { param: 'secondary', label: '화면 유형' },
  UI_ELEMENTS: { param: 'element', label: 'UI 요소' },
  PRODUCT: { param: 'product', label: '서비스' },
  CAPTURE_PERIOD: { param: 'capturePeriod', label: '촬영 시점' },
  SCREEN_LANGUAGE: { param: 'screenLanguage', label: '화면 언어' },
} as const;

function RelaxedSearchLinks({
  relaxations,
  filters,
}: Readonly<{
  relaxations: ScreenshotExplorerState['relaxations'];
  filters: ExplorerFilters;
}>) {
  if (relaxations.length === 0) return null;
  return (
    <ul aria-label="조건 하나만 해제" className="flex flex-wrap justify-center gap-2">
      {relaxations.map(({ filter, totalCount }) => {
        const { param, label } = RELAXATION_FILTERS[filter];
        const href = buildExplorerUrl('/', filters, 'screenType', { [param]: null });
        return (
          <li key={filter}>
            <Link
              href={href}
              className="inline-flex min-h-11 items-center rounded-xl border border-border bg-background px-3 text-sm font-semibold text-foreground hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              {label} 해제 · {totalCount.toLocaleString('ko-KR')}개 화면
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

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
      meta={
        <>
          <span className="truncate">{card.product.name}</span>
          {card.capturedOn && (
            <>
              <MetaSeparator />
              <time dateTime={card.capturedOn} className="shrink-0 tabular-nums">
                {card.capturedOn}
              </time>
            </>
          )}
        </>
      }
      action={<VisualSaveButton kind="screenshot" id={card.id} name={title} enabled appearance="card" />}
    />
  );
}

function screenLanguageOptions(selected: string | null, available: readonly { value: string; label: string }[]) {
  if (!selected || available.some(option => option.value === selected)) return available;
  return [...available, { value: selected, label: selected }];
}

function View(props: ScreenshotExplorerState & { resultPage?: ResultPage; restoreId?: string | null }) {
  const { cards, searchInput, platform, screenType, element, product, capturePeriod, screenLanguage, restoreId } =
    props;
  const searchInputRef = useRef<HTMLInputElement>(null);
  const restoredCard = useRef<HTMLElement | null>(null);
  const counts = useScreenshotFilterCounts();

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

  const glossary = element ? UI_ELEMENT_GLOSSARY[element] : undefined;
  const hasSuggestions = props.suggestions.length > 0;
  const hasAppliedFilters = Boolean(
    props.query || platform || screenType || element || product || capturePeriod || screenLanguage
  );
  const hasFilters = Boolean(searchInput.trim()) || hasAppliedFilters;
  const appliedConditionCount = [
    props.query,
    platform,
    screenType,
    element,
    product,
    capturePeriod,
    screenLanguage,
  ].filter(Boolean).length;
  const onlyQueryApplied = Boolean(props.query) && appliedConditionCount === 1;
  const productName = product ? (cards.find(card => card.product.slug === product)?.product.name ?? product) : null;
  const platformOptions = availableFilterOptions(VISUAL_PLATFORM_OPTIONS, 'platform', counts, platform);
  const screenTypeOptions = availableFilterOptions(VISUAL_SCREEN_TYPE_OPTIONS, 'screenType', counts, screenType);
  const elementOptions = availableFilterOptions(VISUAL_UI_ELEMENT_OPTIONS, 'element', counts, element);
  const capturePeriodOptions = availableFilterOptions(CAPTURE_PERIOD_OPTIONS, 'capturePeriod', counts, capturePeriod);
  // 「촬영일 미상」 alone narrows nothing, so the filter needs at least one dated option.
  const showsCapturePeriod = Boolean(capturePeriod) || capturePeriodOptions.some(option => option.value !== 'UNKNOWN');
  const languageOptions = screenLanguageOptions(
    screenLanguage,
    availableFilterOptions(SCREEN_LANGUAGE_OPTIONS, 'screenLanguage', counts, screenLanguage)
  );
  const showsFilterRow =
    platformOptions.length > 0 ||
    screenTypeOptions.length > 0 ||
    elementOptions.length > 0 ||
    showsCapturePeriod ||
    languageOptions.length > 0 ||
    Boolean(product);
  const resetButton = hasFilters && <ResetFiltersButton onClick={props.onClearFilters} />;
  return (
    <ExplorerShell
      hero={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ExplorerHeading title="화면" />
          <Button as={Link} href="/similar" variant="shadow" color="secondary" size="sm" className="min-h-11">
            이미지로 찾기
          </Button>
        </div>
      }
      state={{ ...props, hasFilters, hasAppliedFilters }}
      searchForm={
        <form onSubmit={props.onSearchSubmit} role="search" className="flex min-w-0 flex-col gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <SearchField
              id="screenshot-search"
              label="화면 검색"
              inputRef={searchInputRef}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={hasSuggestions}
              aria-controls={hasSuggestions ? 'screenshot-search-suggest-listbox' : undefined}
              value={searchInput}
              onChange={event => props.onSearchInputChange(event.currentTarget.value)}
              onFocus={props.onSearchInputFocus}
              placeholder="앱 이름이나 화면으로 검색"
              data-visual-search="screenshots"
            >
              <ProductSearchSuggest
                inputId="screenshot-search"
                inputRef={searchInputRef}
                inputValue={searchInput}
                suggestions={props.suggestions}
                status={props.suggestionStatus}
                onSelect={props.onSuggestionSelect}
                onClose={props.onSuggestClose}
                onReopen={props.onSearchInputFocus}
              />
            </SearchField>
            <Button
              type="submit"
              variant="contained"
              color="primary"
              size="md"
              className="min-h-12 shrink-0 rounded-2xl"
            >
              검색
            </Button>
            {!showsFilterRow && resetButton}
          </div>
          {showsFilterRow && (
            <FilterRow>
              {platformOptions.length > 0 && (
                <SegmentedFilter
                  label="플랫폼"
                  value={platform}
                  options={platformOptions}
                  onChange={props.onPlatformChange}
                />
              )}
              {screenTypeOptions.length > 0 && (
                <SelectFilter
                  id="screenshot-screen-type"
                  label="화면 유형"
                  value={screenType}
                  options={screenTypeOptions}
                  onChange={props.onScreenTypeChange}
                />
              )}
              {elementOptions.length > 0 && (
                <SelectFilter
                  id="screenshot-element"
                  label="UI 요소"
                  value={element}
                  options={elementOptions}
                  onChange={props.onElementChange}
                />
              )}
              {showsCapturePeriod && (
                <SelectFilter
                  id="screenshot-capture-period"
                  label="촬영 시점"
                  value={capturePeriod}
                  options={capturePeriodOptions}
                  onChange={value => props.onCapturePeriodChange(readCapturePeriod(value))}
                />
              )}
              {languageOptions.length > 0 && (
                <SelectFilter
                  id="screenshot-language"
                  label="화면 언어"
                  value={screenLanguage}
                  options={languageOptions}
                  invalid={props.screenLanguageError}
                  onChange={value => props.onScreenLanguageChange(value || null)}
                />
              )}
              {product && productName && (
                <RemovableFilterChip
                  label={productName}
                  removeLabel={`${productName} 서비스 필터 해제`}
                  onRemove={props.onProductClear}
                />
              )}
              {resetButton}
            </FilterRow>
          )}
        </form>
      }
      filterDescription={
        element &&
        glossary && (
          <section
            aria-labelledby="screenshot-element-heading"
            className="space-y-1 rounded-xl border border-border px-4 py-3 text-sm leading-6"
          >
            <h2 id="screenshot-element-heading" className="font-semibold text-foreground">
              {VISUAL_UI_ELEMENT_LABELS[element]}
            </h2>
            <p className="text-foreground">{glossary}</p>
          </section>
        )
      }
      skeleton={<GalleryGridSkeleton />}
      grid={
        <GalleryGrid>
          {cards.map(card => (
            <ScreenshotGalleryCard key={card.id} card={card} resultPage={props.resultPage} />
          ))}
        </GalleryGrid>
      }
      resourceName="화면"
      emptyTitle="아직 공개된 화면이 없어요."
      emptyDescription={onlyQueryApplied ? '다른 검색어로 찾아보세요.' : undefined}
      emptyActionsReplaceReset={
        appliedConditionCount === 1 && props.relaxations.length > 0 && searchInput.trim() === (props.query ?? '')
      }
      emptyActions={
        <RelaxedSearchLinks
          relaxations={props.relaxations}
          filters={{
            query: props.query,
            platform,
            secondary: screenType,
            element,
            product,
            capturePeriod,
            screenLanguage,
          }}
        />
      }
      filterError={props.screenLanguageError ? '화면 언어를 목록에서 다시 골라 주세요.' : undefined}
      unitName="개의 화면"
    />
  );
}

export function ScreenshotExplorer() {
  const state = useScreenshotExplorer();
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
