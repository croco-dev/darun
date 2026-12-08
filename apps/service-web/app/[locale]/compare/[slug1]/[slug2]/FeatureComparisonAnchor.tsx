'use client';

import { useLayoutEffect } from 'react';

export function FeatureComparisonAnchor({ fallbackId }: { fallbackId: string }) {
  useLayoutEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id.startsWith('compare-field-feature-')) return;
    const target = document.getElementById(id) ?? document.getElementById(fallbackId);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  }, [fallbackId]);
  return null;
}
