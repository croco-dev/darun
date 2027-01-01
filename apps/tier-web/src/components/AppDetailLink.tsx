'use client';

import { saveListReturn } from '@/utils/list-return';
import { Link } from '@darun/utils-router';
import type { ReactNode } from 'react';

interface AppDetailLinkProps {
  appId: string;
  className?: string;
  children: ReactNode;
}

/** Opens an app and remembers the current list, so the detail page can lead back to it. */
export function AppDetailLink({ appId, className, children }: AppDetailLinkProps) {
  return (
    <Link
      href={`/apps/${appId}`}
      onClick={() => saveListReturn(appId, `${window.location.pathname}${window.location.search}`)}
      className={className}
    >
      {children}
    </Link>
  );
}
