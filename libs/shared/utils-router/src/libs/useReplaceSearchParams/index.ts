'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';

/**
 * Rewrites the current query string in place, so list filters and pages survive a round trip to a detail page.
 * The update receives a copy of the latest params, including a change that is still navigating; scroll position is left alone.
 */
export function useReplaceSearchParams() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const current = params.toString();
  const latest = useRef(current);
  useEffect(() => {
    latest.current = current;
  }, [current]);
  return useCallback(
    (update: (next: URLSearchParams) => void) => {
      const next = new URLSearchParams(latest.current);
      update(next);
      const query = next.toString();
      latest.current = query;
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router]
  );
}
