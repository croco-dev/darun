'use client';

import { CompareTray } from '@darun/products-shell';
import { usePathname } from '@darun/utils-router';

// The pending selection follows the person while they look for the second service. The comparison itself needs no
// tray, and feature discovery opens the comparison at the browsed feature from a tray of its own.
const PAGES_WITHOUT_SITE_TRAY = /^\/[^/]+\/(?:compare\/|feature-discovery(?:\/|$))/;

export function SiteCompareTray() {
  return PAGES_WITHOUT_SITE_TRAY.test(usePathname() ?? '') ? null : <CompareTray />;
}
