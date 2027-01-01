'use client';

import { AppCard } from '@/components/AppCard';
import { createClient } from '@/utils/supabase/client';
import { Button, EmptyState, Loader2 } from '@darun/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type AppListItem, type AppsCursor, appendNewApps, fetchAppsPage } from './apps/app-list';
import { useListPosition } from './apps/use-list-position';

const LOAD_MORE_ROOT_MARGIN = '320px 0px';

const supabase = createClient();

interface HomeAppsClientProps {
  initialApps: AppListItem[];
  initialTotalCount: number;
  initialNextCursor: AppsCursor | null;
  tier: number;
  initialError?: boolean;
}

export default function HomeAppsClient({
  initialApps,
  initialTotalCount,
  initialNextCursor,
  tier,
  initialError = false,
}: HomeAppsClientProps) {
  const [apps, setApps] = useState<AppListItem[]>(initialApps);
  const [totalCount, setTotalCount] = useState(initialTotalCount);
  const [nextCursor, setNextCursor] = useState(initialNextCursor);
  const hasNextPage = nextCursor !== null;
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [readFailed, setReadFailed] = useState(initialError);
  const [initialSnapshot, setInitialSnapshot] = useState({
    apps: initialApps,
    totalCount: initialTotalCount,
    nextCursor: initialNextCursor,
    error: initialError,
  });
  const loadMoreTriggerRef = useRef<HTMLDivElement | null>(null);
  const activeRequestIdRef = useRef(0);
  const isLoadingMoreRef = useRef(false);
  const hasUserScrolledRef = useRef(false);

  if (
    initialSnapshot.apps !== initialApps ||
    initialSnapshot.totalCount !== initialTotalCount ||
    initialSnapshot.nextCursor !== initialNextCursor ||
    initialSnapshot.error !== initialError
  ) {
    setInitialSnapshot({
      apps: initialApps,
      totalCount: initialTotalCount,
      nextCursor: initialNextCursor,
      error: initialError,
    });
    setApps(initialApps);
    setTotalCount(initialTotalCount);
    setNextCursor(initialNextCursor);
    setIsLoadingMore(false);
    setLoadMoreError(null);
    setReadFailed(initialError);
  }

  useEffect(() => {
    activeRequestIdRef.current += 1;
    isLoadingMoreRef.current = false;
    hasUserScrolledRef.current = false;
  }, [initialSnapshot]);

  useEffect(() => {
    const handleScroll = () => {
      hasUserScrolledRef.current = true;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  const loadMore = useCallback(async () => {
    if (isLoadingMoreRef.current || (!nextCursor && !readFailed)) {
      return;
    }

    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);
    setLoadMoreError(null);

    const requestId = activeRequestIdRef.current;

    try {
      const nextPage = await fetchAppsPage(supabase, {
        after: nextCursor,
        tier,
      });

      if (requestId !== activeRequestIdRef.current) {
        return;
      }

      setApps(currentApps => (readFailed ? nextPage.apps : appendNewApps(currentApps, nextPage.apps)));
      setReadFailed(false);
      setTotalCount(currentCount => nextPage.totalCount ?? currentCount);
      setNextCursor(nextPage.nextCursor);
    } catch {
      if (requestId !== activeRequestIdRef.current) {
        return;
      }

      setLoadMoreError('앱 목록을 불러오지 못했습니다. 다시 시도해 주세요.');
    } finally {
      if (requestId === activeRequestIdRef.current) {
        isLoadingMoreRef.current = false;
        setIsLoadingMore(false);
      }
    }
  }, [nextCursor, readFailed, tier]);

  useListPosition({
    listKey: String(tier),
    apps,
    hasNextPage,
    isReady: !readFailed && !isLoadingMore && !loadMoreError,
    loadMore,
  });

  useEffect(() => {
    const triggerElement = loadMoreTriggerRef.current;

    if (!triggerElement || !hasNextPage) {
      return;
    }

    const observer = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting && hasUserScrolledRef.current) {
          void loadMore();
        }
      },
      { root: null, rootMargin: LOAD_MORE_ROOT_MARGIN }
    );

    observer.observe(triggerElement);

    return () => {
      observer.disconnect();
    };
  }, [hasNextPage, loadMore]);

  return (
    <>
      {!readFailed && apps.length > 0 && (
        <p className="mb-3 text-sm text-muted-foreground">총 {totalCount}개 · 이름순</p>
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
            showTier={false}
          />
        ))}
      </div>
      {!readFailed && apps.length === 0 && <EmptyState size="inline" title="이 티어에 배치된 앱이 아직 없습니다." />}
      {readFailed && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <div className="space-y-1 text-sm">
            <p className="text-foreground">앱 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
            {loadMoreError && <p className="text-muted-foreground">다시 시도했지만 불러오지 못했습니다.</p>}
          </div>
          <Button className="min-h-10" disabled={isLoadingMore} onClick={() => void loadMore()}>
            {isLoadingMore ? '불러오는 중…' : '다시 시도'}
          </Button>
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
                disabled={isLoadingMore}
                onClick={() => void loadMore()}
              >
                {isLoadingMore ? '불러오는 중…' : '앱 더 보기'}
              </Button>
            )}
            {!hasNextPage && !loadMoreError && !isLoadingMore && (
              <p className="text-sm text-muted-foreground">모든 앱을 불러왔습니다.</p>
            )}
          </div>
        </>
      )}
    </>
  );
}
