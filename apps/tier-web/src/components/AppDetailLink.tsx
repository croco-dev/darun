'use client';

import { saveListReturn } from '@/utils/list-return';
import { Link } from '@darun/utils-router';
import type { ReactNode } from 'react';

interface AppDetailLinkProps {
  appId: string;
  /** Apps loaded so far, given by a list that loads more, so returning can load them again. */
  loadedCount?: number;
  className?: string;
  children: ReactNode;
}

/** Opens an app and remembers the current list, so the detail page can lead back to it. */
export function AppDetailLink({ appId, loadedCount, className, children }: AppDetailLinkProps) {
  return (
    <Link
      href={`/apps/${appId}`}
      onClick={event => {
        // These open the app in another tab or window, which does not share this list.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        saveListReturn(
          appId,
          `${window.location.pathname}${window.location.search}`,
          loadedCount === undefined ? undefined : { loadedCount, top: event.currentTarget.getBoundingClientRect().top }
        );
      }}
      className={className}
    >
      {children}
    </Link>
  );
}
