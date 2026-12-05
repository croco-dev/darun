'use client';

import Script from 'next/script';
import { useEffect, useState } from 'react';
import { APPS_SEARCH_PARAM } from './apps/search-param';

const SCRIPT_ID = 'tier-ahrefs-analytics';

function trackPageViews() {
  const script = document.getElementById(SCRIPT_ID);
  const analytics = (window as Window & { AhrefsAnalytics?: { sendEvent: (event: string) => void } }).AhrefsAnalytics;
  if (!script || !analytics) return;

  let lastPageView: string | undefined;
  function readPageLocation() {
    const url = new URL(window.location.href);
    if (url.pathname === '/apps' || url.pathname === '/apps/') url.searchParams.delete(APPS_SEARCH_PARAM);
    return url.href;
  }

  const reportPageView = () => {
    const pageLocation = readPageLocation();
    script.dataset.pageLocation = pageLocation;
    if ('prerendering' in document && document.prerendering === true) return;
    if (lastPageView === pageLocation) return;
    lastPageView = pageLocation;
    try {
      analytics.sendEvent('pageview');
    } catch {
      console.warn('Could not send Tier pageview analytics');
    }
  };

  // Match the vendor's pageview triggers while updating the location used by its other events.
  const history: Record<'pushState' | 'replaceState', History['pushState']> = window.history;
  const { pushState, replaceState } = history;
  const pushWithAnalytics: History['pushState'] = (...args) => {
    pushState.apply(history, args);
    reportPageView();
  };
  const replaceWithAnalytics: History['replaceState'] = (...args) => {
    replaceState.apply(history, args);
    script.dataset.pageLocation = readPageLocation();
  };
  history.pushState = pushWithAnalytics;
  history.replaceState = replaceWithAnalytics;
  window.addEventListener('popstate', reportPageView);
  document.addEventListener('prerenderingchange', reportPageView);
  reportPageView();

  return () => {
    if (history.pushState === pushWithAnalytics) history.pushState = pushState;
    if (history.replaceState === replaceWithAnalytics) history.replaceState = replaceState;
    window.removeEventListener('popstate', reportPageView);
    document.removeEventListener('prerenderingchange', reportPageView);
  };
}

export function TierAnalytics() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (ready) return trackPageViews();
  }, [ready]);

  return (
    <Script
      id={SCRIPT_ID}
      async
      src="https://analytics.ahrefs.com/analytics.js"
      data-key="19qS6SoXo5c041VRvZmh7g"
      data-no-pageview-auto=""
      data-page-location="/"
      onReady={() => setReady(true)}
    />
  );
}
