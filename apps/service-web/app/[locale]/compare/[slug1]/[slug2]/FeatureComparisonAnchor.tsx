'use client';

import { useLayoutEffect } from 'react';

export function FeatureComparisonAnchor() {
  useLayoutEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id.startsWith('compare-field-feature-')) return;
    const row = document.getElementById(id);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'start' });
  }, []);
  return null;
}
