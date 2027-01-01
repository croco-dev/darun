'use client';

import { carryListPosition, DEFAULT_LIST_HREF, readListReturn } from '@/utils/list-return';
import { ChevronLeft, cn, focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useEffect, useRef, useSyncExternalStore } from 'react';

const subscribe = () => () => {};

export function BackToListLink({ appId }: { appId: string }) {
  const href = useSyncExternalStore(
    subscribe,
    () => readListReturn(appId),
    () => DEFAULT_LIST_HREF
  );

  const isReturningRef = useRef(false);

  useEffect(
    () => () => {
      // By now the address is the page that opened, which another click may have changed.
      if (isReturningRef.current) carryListPosition(appId);
    },
    [appId]
  );

  return (
    <Link
      href={href}
      onNavigate={() => {
        isReturningRef.current = true;
      }}
      className={cn(
        'inline-flex min-h-10 items-center gap-1 rounded-lg text-sm text-muted-foreground hover:text-foreground',
        focusRingClassName
      )}
    >
      <ChevronLeft className="size-4" aria-hidden="true" />앱 목록으로
    </Link>
  );
}
