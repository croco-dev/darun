'use client';

import { AppCard } from '@/components/AppCard';
import { inputClassName } from '@/components/styles';
import { createClient } from '@/utils/supabase/client';
import { formatTierParam, getTierDescription, getTierLabel, RANKED_TIERS, type TierValue } from '@/utils/tier';
import { useLinkDestination } from '@/utils/use-link-destination';
import { Button, cn, EmptyState, focusRingClassName, Loader2, PageHeading, Search } from '@darun/ui';
import { Link, useSearchParams } from '@darun/utils-router';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type AppListItem, type AppsCursor, appendNewApps, fetchAppsPage, normalizeAppsSearchTerm } from './app-list';
import { APPS_SEARCH_PARAM, APPS_TIER_PARAM } from './search-param';
import { useListPosition } from './use-list-position';

const SEARCH_DEBOUNCE_MS = 250;
const SEARCH_FAILED_MESSAGE = '검색 결과를 불러오지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.';
const LOAD_MORE_FAILED_MESSAGE = '다음 앱 목록을 불러오지 못했습니다. 다시 시도해 주세요.';
const LOAD_MORE_ROOT_MARGIN = '320px 0px';

const supabase = createClient();

const TIER_FILTERS: ReadonlyArray<TierValue | undefined> = [undefined, ...RANKED_TIERS, null];

export function buildAppsHref(searchTerm: string, tier: TierValue | undefined) {
  const params = new URLSearchParams();
  if (searchTerm) params.set(APPS_SEARCH_PARAM, searchTerm);
  if (tier !== undefined) params.set(APPS_TIER_PARAM, formatTierParam(tier));
  const query = params.toString();
  return query ? `/apps?${query}` : '/apps';
}

interface AppsClientProps {
  /** `undefined` lists every app; otherwise only apps with this tier value. */
  tier?: TierValue;
  initialSearchTerm: string;
  initialApps: AppListItem[];
  initialTotalCount: number;
  initialNextCursor: AppsCursor | null;
}

function readSearchTerm(searchParams: Pick<URLSearchParams, 'get'>) {
  return normalizeAppsSearchTerm(searchParams.get(APPS_SEARCH_PARAM) ?? '');
}

function readLocationSearchTerm() {
  return readSearchTerm(new URLSearchParams(window.location.search));
}

export default function AppsClient({
  tier,
  initialSearchTerm,
  initialApps,
  initialTotalCount,
  initialNextCursor,
}: Readonly<AppsClientProps>) {
  const urlSearchTerm = readSearchTerm(useSearchParams());
  const linkDestination = useLinkDestination(initialApps);
  const [apps, setApps] = useState<AppListItem[]>(initialApps);
  const [draft, setDraft] = useState({ value: initialSearchTerm, urlTerm: initialSearchTerm });
  const [composition, setComposition] = useState<'idle' | 'active' | 'cancelled'>('idle');
  const searchTerm = draft.value;
  const [totalCount, setTotalCount] = useState(initialTotalCount);
  const [nextCursor, setNextCursor] = useState(initialNextCursor);
  const hasNextPage = nextCursor !== null;
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [requestedTerm, setRequestedTerm] = useState(initialSearchTerm);
  const [searchRetry, setSearchRetry] = useState(0);
  const [initialSnapshot, setInitialSnapshot] = useState({
    searchTerm: initialSearchTerm,
    apps: initialApps,
    totalCount: initialTotalCount,
    nextCursor: initialNextCursor,
  });
  const loadMoreTriggerRef = useRef<HTMLDivElement | null>(null);
  const activeRequestIdRef = useRef(0);
  const isLoadingMoreRef = useRef(false);
  const hasUserScrolledRef = useRef(false);
  // Korean input keeps the last letter composing until the next key, so a search can run on an unfinished word.
  // The rest of that word then replaces its history entry instead of adding another one.
  const isInterimSearchRef = useRef(false);

  if (
    urlSearchTerm !== requestedTerm ||
    initialSnapshot.searchTerm !== initialSearchTerm ||
    initialSnapshot.apps !== initialApps ||
    initialSnapshot.totalCount !== initialTotalCount ||
    initialSnapshot.nextCursor !== initialNextCursor
  ) {
    if (urlSearchTerm !== requestedTerm && draft.urlTerm !== urlSearchTerm) {
      setDraft({ value: urlSearchTerm, urlTerm: urlSearchTerm });
    }
    setInitialSnapshot({
      searchTerm: initialSearchTerm,
      apps: initialApps,
      totalCount: initialTotalCount,
      nextCursor: initialNextCursor,
    });
    setRequestedTerm(urlSearchTerm);
    setQueryError(null);
    setLoadMoreError(null);
    setIsLoadingMore(false);
    const hasInitialPage = urlSearchTerm === initialSearchTerm;
    setIsRefreshing(!hasInitialPage);
    setApps(hasInitialPage ? initialApps : []);
    setTotalCount(hasInitialPage ? initialTotalCount : 0);
    setNextCursor(hasInitialPage ? initialNextCursor : null);
  }

  useEffect(() => {
    if (linkDestination) {
      isInterimSearchRef.current = false;
      return;
    }
    const nextTerm = normalizeAppsSearchTerm(draft.value);
    const isComposing = composition === 'active';
    if (draft.urlTerm !== requestedTerm || (isComposing && nextTerm === requestedTerm)) return;

    const currentHref = window.location.href;
    const timeoutId = window.setTimeout(() => {
      if (nextTerm === requestedTerm) {
        isInterimSearchRef.current = false;
        return;
      }
      const url = new URL(currentHref);
      if (window.location.href !== currentHref || readSearchTerm(url.searchParams) !== requestedTerm) return;

      if (nextTerm) url.searchParams.set(APPS_SEARCH_PARAM, nextTerm);
      else url.searchParams.delete(APPS_SEARCH_PARAM);
      setDraft(current => (current === draft ? { value: current.value, urlTerm: nextTerm } : current));
      if (isInterimSearchRef.current) window.history.replaceState(null, '', url);
      else window.history.pushState(null, '', url);
      isInterimSearchRef.current = isComposing;
    }, SEARCH_DEBOUNCE_MS);

    return () => window.clearTimeout(timeoutId);
  }, [composition, draft, linkDestination, requestedTerm]);

  useEffect(() => {
    const restoreSearchTerm = () => {
      const term = readLocationSearchTerm();
      isInterimSearchRef.current = false;
      setDraft({ value: term, urlTerm: term });
      setComposition(current => (current === 'active' ? 'cancelled' : current));
    };
    window.addEventListener('popstate', restoreSearchTerm);
    return () => window.removeEventListener('popstate', restoreSearchTerm);
  }, []);

  const editDraft = (value: string) => {
    const urlTerm = linkDestination ? readSearchTerm(linkDestination.searchParams) : readLocationSearchTerm();
    setDraft({ value, urlTerm });
  };

  useEffect(() => {
    const handleScroll = () => {
      hasUserScrolledRef.current = true;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  useLayoutEffect(() => {
    activeRequestIdRef.current += 1;
    isLoadingMoreRef.current = false;
  }, [requestedTerm, initialSnapshot, searchRetry]);

  useEffect(() => {
    if (requestedTerm === initialSnapshot.searchTerm) {
      return;
    }

    const requestId = activeRequestIdRef.current;
    let isActive = true;

    void fetchAppsPage(supabase, { searchTerm: requestedTerm, tier })
      .then(nextPage => {
        if (!isActive || requestId !== activeRequestIdRef.current) {
          return;
        }

        setApps(nextPage.apps);
        setTotalCount(nextPage.totalCount ?? 0);
        setNextCursor(nextPage.nextCursor);
        setQueryError(null);
      })
      .catch((error: unknown) => {
        if (!isActive || requestId !== activeRequestIdRef.current) {
          return;
        }

        console.error('Failed to search apps:', error);
        setApps([]);
        setTotalCount(0);
        setNextCursor(null);
        setQueryError(SEARCH_FAILED_MESSAGE);
      })
      .finally(() => {
        if (!isActive || requestId !== activeRequestIdRef.current) {
          return;
        }

        setIsRefreshing(false);
      });

    return () => {
      isActive = false;
    };
  }, [requestedTerm, initialSnapshot, searchRetry, tier]);

  const loadMore = useCallback(async () => {
    if (isLoadingMoreRef.current || isRefreshing || !nextCursor || queryError) {
      return;
    }

    isLoadingMoreRef.current = true;
    hasUserScrolledRef.current = false;
    setIsLoadingMore(true);
    setLoadMoreError(null);

    const requestId = activeRequestIdRef.current;

    try {
      const nextPage = await fetchAppsPage(supabase, {
        after: nextCursor,
        searchTerm: requestedTerm,
        tier,
      });

      if (requestId !== activeRequestIdRef.current) {
        return;
      }

      setApps(currentApps => appendNewApps(currentApps, nextPage.apps));
      setTotalCount(currentCount => nextPage.totalCount ?? currentCount);
      setNextCursor(nextPage.nextCursor);
    } catch (error: unknown) {
      if (requestId !== activeRequestIdRef.current) {
        return;
      }

      console.error('Failed to load more apps:', error);
      setLoadMoreError(LOAD_MORE_FAILED_MESSAGE);
    } finally {
      if (requestId === activeRequestIdRef.current) {
        isLoadingMoreRef.current = false;
        setIsLoadingMore(false);
      }
    }
  }, [isRefreshing, nextCursor, queryError, requestedTerm, tier]);

  useListPosition({
    listKey: buildAppsHref(requestedTerm, tier),
    apps,
    hasNextPage,
    isReady: !isRefreshing && !isLoadingMore && !queryError && !loadMoreError,
    loadMore,
  });

  useLayoutEffect(() => {
    const triggerElement = loadMoreTriggerRef.current;

    if (!triggerElement || !hasNextPage || isRefreshing || queryError || loadMoreError) {
      return;
    }

    let isObserving = true;
    let isInitialObservation = true;
    const observer = new IntersectionObserver(
      entries => {
        if (!isObserving) return;
        if (isInitialObservation) {
          isInitialObservation = false;
          return;
        }
        if (entries[0]?.isIntersecting && hasUserScrolledRef.current) {
          void loadMore();
        }
      },
      { root: null, rootMargin: LOAD_MORE_ROOT_MARGIN }
    );

    observer.observe(triggerElement);

    return () => {
      isObserving = false;
      observer.disconnect();
    };
  }, [hasNextPage, isRefreshing, loadMore, queryError, loadMoreError]);

  return (
    <div className="space-y-6 md:space-y-8">
      <section className="space-y-4 border-b border-border pb-6 md:pb-8">
        <PageHeading
          size="sm"
          title="전체 앱"
          subtitle="iOS 26 Liquid Glass 디자인에 얼마나 대응했는지 앱마다 티어로 나눕니다."
        />

        <div className="relative max-w-xl">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="앱 이름 또는 설명 검색"
            placeholder="앱 이름 또는 설명 검색"
            value={searchTerm}
            onChange={e => {
              if (composition === 'cancelled') {
                const input = e.nativeEvent;
                if (
                  input instanceof InputEvent &&
                  (input.isComposing ||
                    input.inputType === 'insertCompositionText' ||
                    input.inputType === 'insertFromComposition')
                ) {
                  return;
                }
                setComposition('idle');
              }
              editDraft(e.target.value);
            }}
            onCompositionStart={() => setComposition('active')}
            onCompositionEnd={e => {
              if (composition !== 'active') return;
              editDraft(e.currentTarget.value);
              setComposition('idle');
            }}
            className={`${inputClassName} pl-9`}
          />
        </div>

        <nav aria-label="티어" className="-mx-1 flex gap-1 overflow-x-auto">
          {TIER_FILTERS.map(filter => {
            const isActive = filter === tier;
            return (
              <Link
                key={filter === undefined ? 'all' : formatTierParam(filter)}
                href={buildAppsHref(normalizeAppsSearchTerm(draft.value), filter)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-lg px-2.5 text-sm transition-colors motion-reduce:transition-none sm:px-3',
                  focusRingClassName,
                  isActive ? 'bg-muted font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {filter === undefined ? '전체' : getTierLabel(filter)}
              </Link>
            );
          })}
        </nav>
        {tier !== undefined && <p className="text-sm text-muted-foreground">{getTierDescription(tier)}</p>}
      </section>

      <section className="space-y-3">
        <p aria-live="polite" className="sr-only">
          {isRefreshing || queryError ? '' : apps.length > 0 ? `앱 ${totalCount}개` : '앱 0개'}
        </p>
        {!queryError && apps.length > 0 && (
          <p className="text-sm text-muted-foreground">
            총 {totalCount}개 결과 · {tier === undefined ? '티어가 정해진 앱부터 이름순' : '이름순'}
          </p>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          {apps.map(app => (
            <AppCard
              key={app.id}
              id={app.id}
              name={app.name}
              description={app.description}
              iconUrl={app.iconUrl}
              tier={app.tier}
              loadedCount={apps.length}
            />
          ))}
        </div>
        {queryError && (
          <div role="alert" className="flex flex-col items-start gap-3">
            <p className="text-sm text-foreground">{queryError}</p>
            <Button
              variant="contained"
              color="secondary"
              size="sm"
              className="min-h-10"
              disabled={isRefreshing || normalizeAppsSearchTerm(searchTerm) !== requestedTerm}
              onClick={() => {
                if (isRefreshing || normalizeAppsSearchTerm(searchTerm) !== requestedTerm) return;
                setIsRefreshing(true);
                setSearchRetry(value => value + 1);
              }}
            >
              다시 시도
            </Button>
          </div>
        )}
        {!queryError && !isRefreshing && apps.length === 0 && (
          <EmptyState
            title={requestedTerm ? '검색 결과가 없습니다.' : '이 분류에 들어간 앱이 아직 없습니다.'}
            titleAs="p"
            description={
              requestedTerm
                ? `${tier === undefined ? '' : `${getTierLabel(tier)} 앱 중에는 `}‘${requestedTerm}’ 검색어가 들어간 앱이 없습니다.`
                : undefined
            }
            className="rounded-2xl bg-muted"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {requestedTerm && tier !== undefined && (
                  <Button
                    as={Link}
                    href={buildAppsHref(normalizeAppsSearchTerm(draft.value), undefined)}
                    variant="shadow"
                    color="secondary"
                    size="sm"
                    className="min-h-10"
                  >
                    전체 티어에서 찾기
                  </Button>
                )}
                <Button
                  as={Link}
                  href={requestedTerm ? buildAppsHref('', tier) : buildAppsHref('', undefined)}
                  variant="shadow"
                  color="secondary"
                  size="sm"
                  className="min-h-10"
                >
                  {requestedTerm ? '검색어 지우기' : '전체 앱 보기'}
                </Button>
              </div>
            }
          />
        )}

        {isRefreshing && (
          <div role="status" className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            <span>검색 결과를 불러오는 중입니다.</span>
          </div>
        )}

        {apps.length > 0 && (
          <>
            <div ref={loadMoreTriggerRef} className="h-1" aria-hidden="true" />
            <div className="flex flex-col items-center gap-3 py-4">
              {isLoadingMore && (
                <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  <span>다음 앱 목록을 불러오는 중입니다.</span>
                </div>
              )}

              {loadMoreError && (
                <div className="flex flex-col items-center gap-2 text-center">
                  <p className="text-sm text-muted-foreground">{loadMoreError}</p>
                  <Button
                    variant="contained"
                    color="secondary"
                    size="sm"
                    className="min-h-10"
                    onClick={() => void loadMore()}
                  >
                    다시 시도
                  </Button>
                </div>
              )}

              {hasNextPage && !loadMoreError && (
                <Button
                  variant="contained"
                  color="secondary"
                  className="min-h-10"
                  disabled={isLoadingMore || isRefreshing}
                  onClick={() => void loadMore()}
                >
                  {isLoadingMore ? '불러오는 중…' : '앱 더 보기'}
                </Button>
              )}

              {!hasNextPage && !loadMoreError && !isRefreshing && (
                <p className="text-sm text-muted-foreground">모든 앱을 불러왔습니다.</p>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
