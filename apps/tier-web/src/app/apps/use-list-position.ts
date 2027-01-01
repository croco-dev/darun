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
  const restoredRef = useRef<{ position: ListPosition; scrollY: number } | null>(null);

  useEffect(() => {
    positionRef.current = readListPosition();
    restoredRef.current = null;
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
    restoredRef.current = { position, scrollY: window.scrollY };
  }, [listKey, apps, hasNextPage, isReady, loadMore]);

  useEffect(() => {
    const onScroll = () => {
      const restored = restoredRef.current;
      // Restoring also fires a scroll event, one that ends where it left the page.
      if (restored && window.scrollY !== restored.scrollY) forgetListPosition(restored.position);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
}
