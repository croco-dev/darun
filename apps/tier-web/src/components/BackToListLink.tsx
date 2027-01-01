'use client';

import { DEFAULT_LIST_HREF, readListReturn, requestListRestore } from '@/utils/list-return';
import { ChevronLeft, cn, focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

export function BackToListLink({ appId }: { appId: string }) {
  const href = useSyncExternalStore(
    subscribe,
    () => readListReturn(appId),
    () => DEFAULT_LIST_HREF
  );

  return (
    <Link
      href={href}
      onNavigate={() => requestListRestore(appId)}
      className={cn(
        'inline-flex min-h-10 items-center gap-1 rounded-lg text-sm text-muted-foreground hover:text-foreground',
        focusRingClassName
      )}
    >
      <ChevronLeft className="size-4" aria-hidden="true" />앱 목록으로
    </Link>
  );
}
