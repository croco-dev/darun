'use client';

import { usePathname } from '@darun/utils-router';
import { useLayoutEffect } from 'react';
import { clearOpenedSelection } from './compareList';

// Rendered with a comparison that did load, so a failed or still loading page leaves the selection in the tray.
export const ComparisonOpened = () => {
  const pathname = usePathname();
  useLayoutEffect(() => clearOpenedSelection(pathname), [pathname]);
  return null;
};
