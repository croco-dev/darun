'use client';

import { ExternalLink, focusRingClassName } from '@darun/ui';
import { useEffect, useState } from 'react';

export function DarunProductLink({ appStoreId, appId }: { appStoreId: string; appId: string }) {
  const [slug, setSlug] = useState<string>();
  useEffect(() => {
    const controller = new AbortController();
    async function lookup() {
      const response = await fetch(`/api/app-store?id=${encodeURIComponent(appStoreId)}`, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]),
      });
      if (!response.ok) return;
      const match = await response.json();
      if (match?.appId === appId && typeof match.slug === 'string' && /^[\p{L}\p{N}_-]+$/u.test(match.slug)) {
        setSlug(match.slug);
      }
    }
    void lookup().catch(() => setSlug(undefined));
    return () => controller.abort();
  }, [appId, appStoreId]);

  if (!slug) return null;
  return (
    <a
      href={`https://www.darun.io/ko/products/${encodeURIComponent(slug)}`}
      className={`inline-flex min-h-10 items-center gap-1 rounded-md text-sm font-semibold underline-offset-4 hover:underline ${focusRingClassName}`}
    >
      Darun에서 소개와 대안 보기
      <ExternalLink aria-hidden="true" className="size-4" />
    </a>
  );
}
