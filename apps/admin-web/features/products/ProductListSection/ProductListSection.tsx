'use client';

import { ProductListTable } from '@darun/products-feature';
import { useReplaceSearchParams, useSearchParams } from '@darun/utils-router';
import { useEffect } from 'react';

export function ProductListSection() {
  const legacyPausedFilter = useSearchParams().get('paused') === '1';
  const replaceParams = useReplaceSearchParams();

  // Bookmarks from before the status filter used ?paused=1 for the paused-only list.
  useEffect(() => {
    if (!legacyPausedFilter) return;
    replaceParams(search => {
      search.delete('paused');
      search.set('status', 'PAUSED');
      search.delete('after');
    });
  }, [legacyPausedFilter, replaceParams]);

  return <ProductListTable />;
}
