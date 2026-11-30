'use client';

import { ProductListTable } from '@darun/products-feature';
import { AdminLoadingState } from '@darun/ui-admin';
import { Suspense, useState } from 'react';

export function ProductListSection() {
  const [pausedOnly, setPausedOnly] = useState(false);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <label className="flex w-fit items-center gap-2 text-sm">
        <input type="checkbox" checked={pausedOnly} onChange={event => setPausedOnly(event.target.checked)} />
        공개 중지된 서비스만
      </label>
      <Suspense fallback={<AdminLoadingState />}>
        <ProductListTable key={String(pausedOnly)} pausedOnly={pausedOnly} />
      </Suspense>
    </div>
  );
}
