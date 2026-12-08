'use client';

import { Button } from '@darun/ui';
import { Link, useNavigate, useSearchParams } from '@darun/utils-router';
import { useEffect, useRef, useState } from 'react';
import { CatalogPagination } from '../apps/CatalogPagination';
import { SaveButton } from '../collections/SaveButton';
import { ExplorerShell } from '../explorer/ExplorerShell';
import type { ExplorerSearchDraft } from '../explorer/useExplorerQuery';
import { buildExplorerUrl, readExplorerQueryParam, type ExplorerFilters } from '../explorer/useExplorerQuery';
import { ProductSearchSuggest } from '../product-search/ProductSearchSuggest';
import { useProductSearchSuggest, type ProductSuggestion } from '../product-search/useProductSearchSuggest';
import { ScreenshotImage } from './ScreenshotImage';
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
  type ScreenshotExplorerState,
  type ScreenshotCard,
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
}: {
  relaxations: ScreenshotExplorerState['relaxations'];
  filters: ExplorerFilters;
}) {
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
              className="inline-flex min-h-11 items-center rounded-lg border border-dark-150 bg-white px-3 text-sm text-dark-900 hover:bg-surface-100 focus-visible:outline-2 focus-visible:outline-dark-900"
            >
              {label} 해제 · {totalCount.toLocaleString('ko-KR')}개 화면
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ScreenshotPreview({
  card,
  showIdentity = false,
  resultPage,
}: {
  card: ScreenshotCard;
  showIdentity?: boolean;
  resultPage?: ResultPage;
}) {
  const title = card.title || card.imageAlt || `${card.product.name} 스크린샷`;
  const detailHref = `/screenshots/${encodeURIComponent(card.id)}`;
  const detailLink = useScreenshotResultLink(detailHref, resultPage, {
    onOpen: () => {
      if (!resultPage) return;
      const listHref = screenshotResultListHref(resultPage.search, card.id);
      window.history.replaceState(window.history.state, '', listHref);
    },
  });
  return (
    <div className="min-w-0">
      <div className="min-w-0">
        <ScreenshotImage
          src={card.imageUrl}
          alt={card.imageAlt || title}
          {...detailLink}
          linkLabel={`${title} 화면 보기`}
          cardSizes={
            showIdentity
              ? '(min-width: 1440px) 266px, (min-width: 1280px) 20vw, (min-width: 768px) 25vw, (min-width: 640px) 33vw, 50vw'
              : '(min-width: 1440px) 215px, (min-width: 768px) 16vw, 33vw'
          }
        />
        <div className="flex justify-end pt-1">
          <SaveButton
            item={{
              kind: 'screenshot',
              id: card.id,
              title,
              imageUrl: card.imageUrl,
              href: detailHref,
              productName: card.product.name,
            }}
          />
        </div>
      </div>
      {showIdentity && (
        <div className="min-w-0 pt-2">
          <Link
            href={`/apps/${encodeURIComponent(card.product.slug)}`}
            className="block truncate text-xs text-dark-600 hover:text-dark-900"
          >
            {card.product.name}
          </Link>
          <Link
            {...detailLink}
            id={resultPage ? screenshotResultCardId(card.id) : undefined}
            className="mt-0.5 block truncate rounded-sm text-sm font-medium text-dark-900 focus-visible:outline-2 focus-visible:outline-dark-900"
          >
            {title}
          </Link>
          {card.capturedOn !== undefined && (
            <p className="mt-0.5 text-xs text-dark-600">
              {card.capturedOn ? <time dateTime={card.capturedOn}>{card.capturedOn}</time> : '촬영일 미상'}
            </p>
          )}
        </div>
      )}
    </div>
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
  return (
    <ExplorerShell
      hero={<h1 className="sr-only">화면 탐색</h1>}
      state={{
        ...props,
        totalCount: props.totalCount,
        hasNextPage: props.pagination ? false : props.hasNextPage,
        hasFilters,
        onClearFilters: clearFilters,
      }}
      searchForm={
        <form
          onSubmit={event => {
            props.onSearchSubmit(event, {
              screenLanguage: readScreenLanguage(props.languageInput),
            });
          }}
          role="search"
          className="flex min-w-0 flex-wrap items-center gap-2"
        >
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
            {
              id: 'capture-period',
              label: '촬영 시점',
              value: capturePeriod,
              options: CAPTURE_PERIOD_OPTIONS,
              change: (value: string) => props.onCapturePeriodChange(readCapturePeriod(value)),
            },
          ].map(filter => (
            <select
              key={filter.id}
              id={`screenshot-${filter.id}`}
              aria-label={filter.label}
              value={filter.value ?? ''}
              onChange={event => filter.change(event.currentTarget.value)}
              className="min-h-11 min-w-28 max-w-full flex-1 cursor-pointer rounded-lg border border-dark-150 bg-white px-2 text-sm text-dark-900 focus:outline-none focus:ring-2 focus:ring-dark-900/60 sm:flex-none"
            >
              <option value="">{filter.label}</option>
              {filter.options.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          ))}
          <input
            aria-label="화면 언어"
            aria-invalid={props.languageInputError && readScreenLanguage(props.languageInput) === screenLanguage}
            placeholder="화면 언어 (예: ko)"
            list="screenshot-language-options"
            value={props.languageInput}
            onChange={event => props.setLanguageInput(event.currentTarget.value)}
            maxLength={100}
            pattern="[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*"
            autoComplete="off"
            className="min-h-11 w-36 min-w-0 max-w-full rounded-lg border border-dark-150 bg-white px-2 text-sm text-dark-900 placeholder:text-dark-500 focus:outline-none focus:ring-2 focus:ring-dark-900/60"
          />
          <datalist id="screenshot-language-options">
            <option value="ko" label="한국어" />
            <option value="en" label="영어" />
            <option value="ja" label="일본어" />
            <option value="zh" label="중국어" />
          </datalist>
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
              onClick={clearFilters}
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
            className="space-y-1 rounded-xl border border-dark-150 bg-surface-50 px-4 py-3 text-sm leading-6"
          >
            <h2 id="screenshot-element-heading" className="font-semibold text-dark-900">
              {VISUAL_UI_ELEMENT_LABELS[element]}
            </h2>
            <p className="text-dark-900">{glossaryEntry.definition}</p>
            <p className="text-dark-600">{glossaryEntry.distinction}</p>
          </section>
        )
      }
      skeleton={
        <div aria-hidden="true" className="grid grid-cols-1 gap-10 md:grid-cols-2">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="h-96 animate-pulse rounded-lg bg-surface-100 motion-reduce:animate-none" />
          ))}
        </div>
      }
      grid={
        catalogMode ? (
          <ul className="grid grid-cols-1 gap-x-10 gap-y-12 md:grid-cols-2">
            {groups.map(({ product: app, screenshots }) => (
              <li key={app.id} className="min-w-0">
                <div className="mb-4 flex min-w-0 items-center justify-between gap-3">
                  <Link
                    href={`/apps/${encodeURIComponent(app.slug)}`}
                    className="flex min-w-0 items-center gap-2.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900"
                  >
                    <img
                      src={app.logoUrl || '/images/default-product-icon.svg'}
                      alt=""
                      width={32}
                      height={32}
                      loading="lazy"
                      className="h-8 w-8 shrink-0 rounded-lg object-contain"
                    />
                    <span className="truncate text-sm font-semibold text-dark-900">{app.name}</span>
                  </Link>
                  <Link
                    href={`/apps/${encodeURIComponent(app.slug)}`}
                    className="shrink-0 text-xs text-dark-500 hover:text-dark-900"
                    aria-label={`${app.name} 화면 ${app.screenshotCount ?? screenshots.length}개 모두 보기`}
                  >
                    {app.screenshotCount ?? screenshots.length}개 화면 ↗
                  </Link>
                </div>
                <div className="grid grid-cols-3 items-start gap-2 sm:gap-3">
                  {screenshots.slice(0, 3).map(card => (
                    <ScreenshotPreview key={card.id} card={card} />
                  ))}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="grid grid-cols-2 items-start gap-x-3 gap-y-7 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
            {cards.map(card => (
              <li key={card.id} className="min-w-0">
                <ScreenshotPreview card={card} showIdentity resultPage={props.resultPage} />
              </li>
            ))}
          </ul>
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

function CatalogExplorer({ searchDraft }: { searchDraft: ScreenshotSearchDraft }) {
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
      {...searchDraft}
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

function FilteredExplorer({ searchDraft }: { searchDraft: ScreenshotSearchDraft }) {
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
