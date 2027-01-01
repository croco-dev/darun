import { forgetListPosition, type ListPosition, readListPosition } from '@/utils/list-return';
import { useEffect, useRef } from 'react';
import { type AppListItem, APPS_PAGE_SIZE } from './app-list';

interface ListPositionOptions {
  /** Identifies the list shown now; a new search reads its own position. */
  listKey: string;
  apps: readonly AppListItem[];
  hasNextPage: boolean;
  /** False while a page is loading or waits for a retry. */
  isReady: boolean;
  loadMore: () => Promise<void>;
}

/** After returning from an app, loads pages until that app is listed again and puts it back where it was. */
export function useListPosition({ listKey, apps, hasNextPage, isReady, loadMore }: ListPositionOptions) {
  const positionRef = useRef<ListPosition | null>(null);
  const restoredScrollRef = useRef<number | null>(null);

  useEffect(() => {
    positionRef.current = readListPosition();
    restoredScrollRef.current = null;
  }, [listKey]);

  useEffect(() => {
    const position = positionRef.current;
    if (!position || !isReady) return;

    const isListed = apps.some(app => app.id === position.appId);
    // One more page than before leaves room for apps added above it; an app that left the list is not chased further.
    if (!isListed && hasNextPage && apps.length < position.loadedCount + APPS_PAGE_SIZE) {
      void loadMore();
      return;
    }

    const link = isListed && document.querySelector(`a[href="/apps/${position.appId}"]`);
    if (link) window.scrollBy({ top: link.getBoundingClientRect().top - position.top, behavior: 'instant' });
    positionRef.current = null;
    restoredScrollRef.current = window.scrollY;
  }, [listKey, apps, hasNextPage, isReady, loadMore]);

  useEffect(() => {
    const onScroll = () => {
      // Restoring also fires a scroll event, one that ends where it left the page.
      if (restoredScrollRef.current === null || window.scrollY === restoredScrollRef.current) return;
      restoredScrollRef.current = null;
      forgetListPosition();
    };
    // The address and its saved position already belong to the next list while this one is still on screen.
    const onPopState = () => {
      restoredScrollRef.current = null;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('popstate', onPopState);
    };
  }, []);
}
