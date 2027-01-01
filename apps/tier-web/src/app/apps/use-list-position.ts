import { type ListPosition, readListPosition } from '@/utils/list-return';
import { useEffect, useState } from 'react';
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
  const [position, setPosition] = useState<ListPosition | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- The server cannot know this history entry's position.
    setPosition(readListPosition());
  }, [listKey]);

  useEffect(() => {
    if (!position || !isReady) return;

    const isListed = apps.some(app => app.id === position.appId);
    // One more page than before leaves room for apps added above it; an app that left the list is not chased further.
    if (!isListed && hasNextPage && apps.length < position.loadedCount + APPS_PAGE_SIZE) {
      void loadMore();
      return;
    }

    const link = isListed && document.querySelector(`a[href="/apps/${position.appId}"]`);
    if (link) window.scrollBy({ top: link.getBoundingClientRect().top - position.top, behavior: 'instant' });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Restoring ends once the app is on screen.
    setPosition(null);
  }, [position, apps, hasNextPage, isReady, loadMore]);
}
