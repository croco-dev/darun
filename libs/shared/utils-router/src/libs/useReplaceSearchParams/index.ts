'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';

/**
 * Rewrites the current query string in place, so list filters and pages survive a round trip to a detail page.
 * The update receives a copy of the current params; scroll position is left alone.
 */
export function useReplaceSearchParams() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  return useCallback(
    (update: (next: URLSearchParams) => void) => {
      const next = new URLSearchParams(params.toString());
      update(next);
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [params, pathname, router]
  );
}
