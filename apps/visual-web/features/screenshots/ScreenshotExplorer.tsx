'use client';

import { Button } from '@darun/ui';
import { Link, useNavigate, useSearchParams } from '@darun/utils-router';
import { useEffect, useRef, useState } from 'react';
import { AppCardGrid, AppCardGridSkeleton } from '../apps/AppCardGrid';
import { ExplorerHeading } from '../explorer/ExplorerHeading';
import { ExplorerShell } from '../explorer/ExplorerShell';
import {
  FilterRow,
  RemovableFilterChip,
  ResetFiltersButton,
  SearchField,
  SegmentedFilter,
  SelectFilter,
  TextFilter,
} from '../explorer/FilterControls';
import { buildPageNavigation } from '../explorer/pageTrail';
import {
  buildExplorerUrl,
  readExplorerQueryParam,
  type ExplorerFilters,
  type ExplorerSearchDraft,
} from '../explorer/useExplorerQuery';
import { GalleryCard, GalleryGrid, GalleryGridSkeleton, MetaSeparator } from '../gallery/GalleryCard';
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
import {
  CAPTURE_PERIOD_OPTIONS,
  readCapturePeriod,
  readScreenLanguage,
  readScreenshotFilters,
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
              href={href === '/' ? '/?view=screenshots' : href}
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
          {card.capturedOn !== undefined && (
            <>
              <MetaSeparator />
              {card.capturedOn ? (
                <time dateTime={card.capturedOn} className="shrink-0 tabular-nums">
                  {card.capturedOn}
                </time>
              ) : (
                <span className="shrink-0">촬영일 미상</span>
              )}
            </>
          )}
        </>
      }
      action={<VisualSaveButton kind="screenshot" id={card.id} enabled appearance="card" />}
    />
  );
}

type LanguageDraft = { languageInput: string; setLanguageInput: (value: string) => void };
type ScreenshotSearchDraft = ExplorerSearchDraft & LanguageDraft;

function View(
  props: ScreenshotExplorerState &
    LanguageDraft & { catalogMode?: boolean; resultPage?: ResultPage; restoreId?: string | null }
) {
  const {
    cards,
    searchInput,
    platform,
    screenType,
    element,
    product,
    capturePeriod,
    screenLanguage,
    catalogMode,
    restoreId,
  } = props;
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
  const hasFilters = Boolean(
    searchInput.trim() ||
    props.languageInput ||
    platform ||
    screenType ||
    element ||
    product ||
    capturePeriod ||
    screenLanguage
  );
  const clearFilters = () => {
    props.setLanguageInput('');
    props.onClearFilters();
  };
  const productName = product ? (cards.find(card => card.product.slug === product)?.product.name ?? product) : null;
  return (
    <ExplorerShell
      hero={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ExplorerHeading title="화면" description="서비스의 실제 화면을 앱, 화면 유형, UI 요소로 찾아보세요." />
          <Button as={Link} href="/similar" variant="shadow" color="secondary" size="sm" className="min-h-11">
            이미지로 찾기
          </Button>
        </div>
      }
      state={{
        ...props,
        hasFilters,
        hasAppliedFilters: Boolean(
          props.query || platform || screenType || element || product || capturePeriod || screenLanguage
        ),
        onClearFilters: clearFilters,
      }}
      searchForm={
        <form
          onSubmit={event => {
            props.onSearchSubmit(event, { screenLanguage: readScreenLanguage(props.languageInput) });
          }}
          role="search"
          className="flex min-w-0 flex-col gap-3"
        >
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
                isSearching={props.isSearchingSuggestions}
                onSelect={props.onSuggestionSelect}
                onClose={props.onSuggestClose}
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
          </div>
          <FilterRow>
            <SegmentedFilter
              label="플랫폼"
              value={platform}
              options={VISUAL_PLATFORM_OPTIONS}
              onChange={props.onPlatformChange}
            />
            <SelectFilter
              id="screenshot-screen-type"
              label="화면 유형"
              value={screenType}
              options={VISUAL_SCREEN_TYPE_OPTIONS}
              onChange={props.onScreenTypeChange}
            />
            <SelectFilter
              id="screenshot-element"
              label="UI 요소"
              value={element}
              options={VISUAL_UI_ELEMENT_OPTIONS}
              onChange={props.onElementChange}
            />
            <SelectFilter
              id="screenshot-capture-period"
              label="촬영 시점"
              value={capturePeriod}
              options={CAPTURE_PERIOD_OPTIONS}
              onChange={value => props.onCapturePeriodChange(readCapturePeriod(value))}
            />
            <TextFilter
              id="screenshot-language"
              label="화면 언어"
              value={props.languageInput}
              invalid={props.languageInputError && readScreenLanguage(props.languageInput) === screenLanguage}
              onChange={props.setLanguageInput}
              placeholder="예: ko"
              list="screenshot-language-options"
              maxLength={100}
              pattern="[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*"
              autoComplete="off"
            />
            <datalist id="screenshot-language-options">
              <option value="ko" label="한국어" />
              <option value="en" label="영어" />
              <option value="ja" label="일본어" />
              <option value="zh" label="중국어" />
            </datalist>
            {product && productName && (
              <RemovableFilterChip
                label={productName}
                removeLabel={`${productName} 서비스 필터 해제`}
                onRemove={props.onProductClear}
              />
            )}
            {hasFilters && <ResetFiltersButton onClick={clearFilters} />}
          </FilterRow>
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
      resourceName={catalogMode ? '앱' : '화면'}
      emptyTitle="아직 공개된 화면이 없어요."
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
            showScreenshots: props.showScreenshots,
          }}
        />
      }
      filterError={props.languageInputError ? '화면 언어를 ko 또는 en-US 같은 언어 태그로 입력해 주세요.' : undefined}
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

function CatalogExplorer({ searchDraft }: Readonly<{ searchDraft: ScreenshotSearchDraft }>) {
  const navigate = useNavigate();
  const catalog = useScreenshotCatalog();
  const { cards, loading, networkError, retry } = catalog;
  const searchParams = useSearchParams();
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
      {...searchDraft}
      cards={cards}
      loading={loading}
      networkError={networkError}
      retry={retry}
      error={undefined}
      queryLengthError={false}
      totalCount={catalog.totalCount}
      pagination={{
        ...buildPageNavigation('/', searchParams, catalog.hasNextPage ? catalog.endCursor : null),
        firstHref: '/',
      }}
      searchInput={searchInput}
      platform={null}
      secondary={null}
      product={null}
      query={null}
      screenType={null}
      element={null}
      capturePeriod={null}
      screenLanguage={null}
      relaxations={[]}
      onCapturePeriodChange={value => navigateFilter({ capturePeriod: value })}
      onSearchInputChange={value => {
        setSearchInput(value);
        suggest(value);
      }}
      onSearchSubmit={(event, updates) => {
        event.preventDefault();
        clearSuggestions();
        navigateFilter({ ...updates, q: searchInput.trim() || null });
      }}
      onPlatformChange={value => navigateFilter({ platform: value || null })}
      onSecondaryChange={value => navigateFilter({ secondary: value || null })}
      onScreenTypeChange={value => navigateFilter({ secondary: value || null })}
      onElementChange={value => navigateFilter({ element: value || null })}
      onClearFilters={clear}
      onProductClear={clear}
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

function FilteredExplorer({ searchDraft }: Readonly<{ searchDraft: ScreenshotSearchDraft }>) {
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
      {...searchDraft}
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
  const filters = readScreenshotFilters(searchParams);
  const [searchInput, setSearchInput] = useState(query ?? '');
  const appliedLanguage = filters.screenLanguage ?? '';
  const [languageInput, setLanguageInput] = useState(appliedLanguage);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Only submitted URL queries replace a draft.
    setSearchInput(query ?? '');
  }, [query]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Restore the language input when its URL value changes.
    setLanguageInput(appliedLanguage);
  }, [appliedLanguage]);
  const searchDraft = { searchInput, setSearchInput, languageInput, setLanguageInput };
  const filtered = Object.values(filters).some(Boolean);
  return filtered ? <FilteredExplorer searchDraft={searchDraft} /> : <CatalogExplorer searchDraft={searchDraft} />;
}
