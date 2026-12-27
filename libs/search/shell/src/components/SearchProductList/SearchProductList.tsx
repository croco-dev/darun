'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { AnalyticsEvents, track } from '@darun/analytics-client';
import { ProductCard } from '@darun/products-shell';
import {
  CompactCategoriesForSearchProductListDocument,
  CompactTrendingPreviewForSearchProductListDocument,
  SearchProductNamesForKeyboardCorrectionDocument,
} from '@darun/provider-graphql';
import { matchRegisteredName } from '@darun/search-domain/names';
import { Button, buttonVariants, canOptimizeImage, cn, focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import Image from 'next/image';
import { Component, memo, Suspense, useDeferredValue, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { ALL_CATEGORIES } from '../allCategories';
import { CategoriesMoreLink } from '../CategoriesMoreLink';
import { SearchProductListSkeleton } from '../SearchProductListSkeleton';
import { SearchResultFailure } from '../SearchResultFailure';
import { SearchIntentLink, useSearchIntentSuggestion } from '../SearchSuggestions';
import { convertKoreanKeyboard } from './convertKoreanKeyboard';
import { OfficialUrlSearch, officialUrlFromQuery } from './OfficialUrlSearch';
import {
  type SearchProduct,
  type SearchResultRef,
  useSearchDiscontinuationNotices,
  useSearchProductList,
  useSearchProductListQuery,
} from './useSearchProductList';

function trackShortcutActivation(trackClick: () => void) {
  return {
    onClick: trackClick,
    onAuxClick: (event: MouseEvent<HTMLAnchorElement>) => {
      if (event.button === 1) trackClick();
    },
  };
}

gql`
  query CompactCategoriesForSearchProductList($first: Int!, $locale: String!) {
    categories(first: $first, locale: $locale) {
      id
      slug
      labelKo
      labelEn
    }
  }
`;

gql`
  query CompactTrendingPreviewForSearchProductList($first: Int!, $locale: String!) {
    rankedProducts(first: $first, locale: $locale) {
      id
      name
      slug
      logoUrl
      summary
      tags {
        id
        name
      }
    }
  }
`;

gql`
  query SearchProductNamesForKeyboardCorrection($candidate: String!) {
    searchProducts(query: $candidate) {
      id
      name
    }
  }
`;

export function SearchProductList({ query }: { query: string }) {
  const locale = useLocale();
  return <SearchProductMatches key={JSON.stringify([locale, query])} query={query} locale={locale} />;
}

type EmptyProductSearchState = 'loading' | 'hidden' | 'no-matches';

function SearchProductMatches({ query, locale }: { query: string; locale: string }) {
  const t = useTranslations('Search');
  const { data, loading, error, refetch } = useSearchDiscontinuationNotices(query.trim());
  const intent = useSearchIntentSuggestion(query);
  const notices = !loading && !error ? data?.searchProductDiscontinuationNotices : undefined;
  // The notices often load while the results are still hydrating. An urgent prop change would make React drop the
  // server-rendered results and show the skeleton, so the results receive it as a deferred one.
  const emptyState = useDeferredValue<EmptyProductSearchState>(
    notices?.length || intent.suggestion ? 'hidden' : loading || intent.loading ? 'loading' : 'no-matches'
  );

  return (
    <div className="flex flex-col gap-6">
      {intent.suggestion && <SearchIntentLink suggestion={intent.suggestion} />}
      {!!notices?.length && (
        <section
          aria-labelledby="search-discontinuation-notices"
          className="flex flex-col gap-2 rounded-xl border border-border p-4"
        >
          <h2 id="search-discontinuation-notices" className="text-sm font-semibold text-muted-foreground">
            {t('list.discontinuationNotices')}
          </h2>
          <ul className="space-y-2">
            {notices.map(notice => (
              <li key={notice.slug}>
                <Link
                  className="font-semibold text-primary underline underline-offset-4 [overflow-wrap:anywhere]"
                  href={`/${locale}/products/${encodeURIComponent(notice.slug)}?from=search`}
                >
                  {notice.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!loading && error && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-muted-foreground">
            {t('list.discontinuationError')}
          </p>
          <Button type="button" size="sm" variant="text" onClick={() => void refetch().catch(() => {})}>
            {t('list.empty.retry')}
          </Button>
        </div>
      )}
      <ProductBoundary>
        <SearchProductRequest query={query} locale={locale} emptyState={emptyState} />
      </ProductBoundary>
    </div>
  );
}

class ProductBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <SearchResultFailure retry={() => this.setState({ failed: false })} />
    ) : (
      this.props.children
    );
  }
}

const SearchProductRequest = memo(function SearchProductRequest({
  query,
  locale,
  emptyState,
}: {
  query: string;
  locale: string;
  emptyState: EmptyProductSearchState;
}) {
  // Keep the request mounted while Suspense is showing the skeleton so leaving the page releases it.
  const result = useSearchProductListQuery(query, locale);
  return (
    <Suspense fallback={<SearchProductListSkeleton />}>
      <SearchProductListContent query={query} result={result} emptyState={emptyState} />
    </Suspense>
  );
});

function SearchProductListContent({
  query,
  result,
  emptyState,
}: {
  query: string;
  result: SearchResultRef;
  emptyState: EmptyProductSearchState;
}) {
  const products = useSearchProductList(query, result);
  if (products.length) return <PublishedSearchResults products={products} query={query.trim()} />;
  if (emptyState === 'loading') return <SearchProductListSkeleton />;
  if (emptyState === 'no-matches') return <EmptySearchResults query={query.trim()} />;
  return null;
}

function PublishedSearchResults({ products, query }: { products: SearchProduct[]; query: string }) {
  const t = useTranslations('Search');
  const locale = useLocale();

  const [screenView, setScreenView] = useState(false);
  const hasScreens = products.some(product => product.coverScreenshot?.imageUrl);
  const showScreens = screenView && hasScreens;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span role="status" aria-live="polite" className="text-sm text-muted-foreground">
            {t('list.resultCount', { count: products.length })}
          </span>
          <NamedCategoryLink query={query} />
        </div>
        {hasScreens && (
          <Button
            type="button"
            size="sm"
            variant="shadow"
            color={showScreens ? 'primary' : 'secondary'}
            aria-pressed={showScreens}
            onClick={() => setScreenView(current => !current)}
          >
            {t('list.screenView')}
          </Button>
        )}
      </div>
      <div
        role="group"
        aria-label={t('page.resultTitle', { query })}
        className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 lg:gap-5"
      >
        {products.map(product => (
          <ProductCard
            key={product.id}
            product={product}
            href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=search`}
            source="search"
            compareSource="search"
          >
            {product.match && (
              <p className="mt-3 text-xs leading-relaxed break-words text-muted-foreground">
                <span className="font-semibold text-foreground">{t(`list.matchField.${product.match.field}`)}</span>
                {' · '}
                {product.match.excerpt}
              </p>
            )}
            {showScreens && (
              <div className="relative mt-3 flex aspect-[16/10] items-center justify-center overflow-hidden rounded-lg border border-border bg-muted text-center">
                {product.coverScreenshot?.imageUrl ? (
                  <Image
                    src={product.coverScreenshot.imageUrl}
                    alt={product.coverScreenshot.imageAlt}
                    fill
                    sizes="(max-width: 767px) 44vw, (max-width: 1023px) 30vw, 260px"
                    className="object-contain"
                    unoptimized={!canOptimizeImage(product.coverScreenshot.imageUrl)}
                  />
                ) : (
                  <span className="px-2 text-xs text-muted-foreground">{t('list.noCoverScreenshot')}</span>
                )}
              </div>
            )}
          </ProductCard>
        ))}
      </div>
    </div>
  );
}

const SHOWN_CATEGORIES = 8;
const HANGUL = /\p{Script=Hangul}/u;

function useAllCategories(locale: string) {
  return useQuery(CompactCategoriesForSearchProductListDocument, {
    variables: { first: ALL_CATEGORIES, locale },
  });
}

function findNamedCategory<T extends { labelKo: string; labelEn: string }>(categories: readonly T[], query: string) {
  return categories.find(category =>
    [category.labelKo, category.labelEn].some(label => label.toLowerCase() === query.toLowerCase())
  );
}

function NamedCategoryLink({ query }: Readonly<{ query: string }>) {
  const t = useTranslations('Search');
  const locale = useLocale();
  const category = findNamedCategory(useAllCategories(locale).data?.categories ?? [], query);
  if (!category) return null;
  return (
    <Link
      href={`/${locale}/categories/${encodeURIComponent(category.slug)}`}
      className={cn(
        focusRingClassName,
        'inline-flex min-h-10 items-center rounded-md text-sm font-semibold text-foreground underline underline-offset-4 pointer-fine:min-h-0'
      )}
      {...trackShortcutActivation(() =>
        track(AnalyticsEvents.CATEGORY_CHIP_CLICKED, { categorySlug: category.slug, source: 'search-results' })
      )}
    >
      {t('list.empty.openCategory', { name: locale === 'ko' ? category.labelKo : category.labelEn })}
    </Link>
  );
}

function EmptySearchResults({ query }: { query: string }) {
  const t = useTranslations('Search');
  const locale = useLocale();
  const candidate = convertKoreanKeyboard(query);
  const officialUrl = officialUrlFromQuery(query);
  const categoriesQuery = useAllCategories(locale);
  const trendingQuery = useQuery(CompactTrendingPreviewForSearchProductListDocument, {
    fetchPolicy: 'no-cache',
    context: { queryDeduplication: false },
    variables: { first: 3, locale },
  });

  const allCategories = categoriesQuery.data?.categories ?? [];
  const namedCategory = findNamedCategory(allCategories, query);
  const categories = [
    ...(namedCategory ? [namedCategory] : []),
    ...allCategories.filter(category => category !== namedCategory),
  ].slice(0, SHOWN_CATEGORIES);
  const trendingProducts = trendingQuery.data?.rankedProducts ?? [];

  const getNoResultsMessage = () => {
    try {
      return t('list.empty.noResults', { query });
    } catch {
      return t('list.empty.title');
    }
  };

  const officialUrlSearch = <OfficialUrlSearch key={query} initialUrl={officialUrl ?? ''} />;

  // An address query is answered by the official-address lookup, so it leads instead of a second "no results" notice.
  return (
    <div className="flex flex-col gap-8">
      {officialUrl ? (
        officialUrlSearch
      ) : (
        <div className="flex max-w-full flex-col gap-1">
          <p className="text-base font-semibold text-foreground break-words break-keep">{getNoResultsMessage()}</p>
          {!namedCategory && (
            <p className="text-sm text-muted-foreground break-words break-keep">
              {t(HANGUL.test(query) ? 'list.empty.description' : 'list.empty.descriptionLatin')}
            </p>
          )}
          {candidate && <KeyboardSearchSuggestion candidate={candidate} />}
          {namedCategory && (
            <Link
              href={`/${locale}/categories/${encodeURIComponent(namedCategory.slug)}`}
              className={buttonVariants({ className: 'mt-3 self-start' })}
              {...trackShortcutActivation(() =>
                track(AnalyticsEvents.CATEGORY_CHIP_CLICKED, { categorySlug: namedCategory.slug, source: 'empty-grid' })
              )}
            >
              {t('list.empty.openCategory', {
                name: locale === 'ko' ? namedCategory.labelKo : namedCategory.labelEn,
              })}
            </Link>
          )}
        </div>
      )}
      {!officialUrl && officialUrlSearch}
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm font-semibold text-foreground break-words break-keep">{t('list.empty.categories')}</p>
            <CategoriesMoreLink label={t('list.empty.categoriesMore')} />
          </div>
          <div
            data-testid="search-empty-categories"
            className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
            role="group"
            aria-label={t('list.empty.categories')}
            aria-busy={categoriesQuery.loading}
          >
            <SuggestionStatus
              loading={categoriesQuery.loading}
              errorMessage={categoriesQuery.error ? t('list.empty.categoriesError') : undefined}
              emptyMessage={categories.length === 0 ? t('list.empty.categoriesEmpty') : undefined}
              retry={() => categoriesQuery.refetch()}
            />
            {!categoriesQuery.loading &&
              !categoriesQuery.error &&
              categories.map(category => (
                <Link
                  key={category.id}
                  href={`/${locale}/categories/${encodeURIComponent(category.slug)}`}
                  {...trackShortcutActivation(() =>
                    track(AnalyticsEvents.CATEGORY_CHIP_CLICKED, {
                      categorySlug: category.slug,
                      source: 'empty-grid',
                    })
                  )}
                  className={cn(
                    focusRingClassName,
                    'flex min-h-11 items-center rounded-xl border border-border bg-background px-4 text-left text-sm font-medium text-foreground transition-colors duration-150 hover:border-border-strong hover:bg-muted motion-reduce:transition-none'
                  )}
                >
                  <span className="truncate">{locale === 'ko' ? category.labelKo : category.labelEn}</span>
                </Link>
              ))}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-sm font-semibold text-foreground break-words break-keep">{t('list.empty.trending')}</p>
          <div
            data-testid="search-empty-trending"
            aria-busy={trendingQuery.loading}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3"
          >
            <SuggestionStatus
              loading={trendingQuery.loading}
              errorMessage={trendingQuery.error ? t('list.empty.trendingError') : undefined}
              emptyMessage={trendingProducts.length === 0 ? t('list.empty.trendingEmpty') : undefined}
              retry={() => trendingQuery.refetch()}
            />
            {!trendingQuery.loading &&
              !trendingQuery.error &&
              trendingProducts.map((product, index) => (
                <div key={product.id} className="h-full min-w-0">
                  <ProductCard
                    product={product}
                    rank={index + 1}
                    href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=empty-stripe`}
                    source="search-empty"
                    {...trackShortcutActivation(() =>
                      track(AnalyticsEvents.RANKED_PRODUCT_CLICKED, {
                        productSlug: product.slug,
                        source: 'search-empty-trending',
                      })
                    )}
                  />
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function KeyboardSearchSuggestion({ candidate }: { candidate: string }) {
  const locale = useLocale();
  const t = useTranslations('Search');
  const normalizedCandidate = candidate.toLowerCase();
  const { data, dataState, error, loading } = useQuery(SearchProductNamesForKeyboardCorrectionDocument, {
    // The default locale returns the original names used by the search index.
    variables: { candidate: normalizedCandidate },
    fetchPolicy: 'no-cache',
    context: { queryDeduplication: false },
  });
  const match =
    dataState === 'complete' && !loading && !error
      ? data.searchProducts.find(product => matchRegisteredName([product.name], normalizedCandidate) > 0)
      : undefined;

  return (
    <div aria-live="polite">
      {match && (
        <Link
          href={`/${locale}/search/product?query=${encodeURIComponent(match.name)}`}
          prefetch={false}
          className={cn(
            focusRingClassName,
            'mt-3 inline-flex min-h-11 max-w-full items-center justify-center rounded-xl border border-border bg-background px-4 py-2 text-sm font-semibold break-words text-foreground shadow-button transition-colors hover:border-border-strong hover:bg-muted'
          )}
        >
          <span className="min-w-0 wrap-anywhere">{t('list.empty.keyboardCorrection', { query: match.name })}</span>
        </Link>
      )}
    </div>
  );
}

function SuggestionStatus({
  loading,
  errorMessage,
  emptyMessage,
  retry,
}: Readonly<{
  loading: boolean;
  errorMessage?: string;
  emptyMessage?: string;
  retry: () => Promise<unknown>;
}>) {
  const t = useTranslations('Search');
  const retrying = useRef(false);
  if (loading) {
    return <output className="col-span-full text-sm text-muted-foreground">{t('list.empty.loading')}</output>;
  }
  if (!errorMessage) {
    return emptyMessage ? <p className="col-span-full text-sm text-muted-foreground">{emptyMessage}</p> : null;
  }
  return (
    <div className="col-span-full flex flex-col items-start gap-2">
      <p role="alert" className="text-sm text-muted-foreground">
        {errorMessage}
      </p>
      <Button
        type="button"
        size="sm"
        onClick={() => {
          if (retrying.current) return;
          retrying.current = true;
          void retry()
            .catch(() => {})
            .finally(() => {
              retrying.current = false;
            });
        }}
      >
        {t('list.empty.retry')}
      </Button>
    </div>
  );
}
