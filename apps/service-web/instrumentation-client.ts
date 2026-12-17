// Next.js runs this file before client hydration, including Turbopack builds.
// The config you add here will be used whenever a users loads a page in their browser.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from '@sentry/nextjs';

// 공유 목록의 URL 조각은 열람·추가 권한이므로 세션 녹화나 오류 보고에 담지 않는다.
if (typeof location === 'undefined' || !location.pathname.startsWith('/shortlist/')) {
  Sentry.init({
    dsn: 'https://14122c7a96c0bbf2326ceea19d0c9bcd@o1088571.ingest.us.sentry.io/4508023095361536',

    // Add optional integrations for additional features
    integrations: [Sentry.replayIntegration()],

    // Define how likely traces are sampled. Adjust this value in production, or use tracesSampler for greater control.
    tracesSampleRate: 0.1, // 운영 비용 절감을 위해 10%로 조정

    // Define how likely Replay events are sampled.
    // This sets the sample rate to be 10%. You may want this to be 100% while
    // in development and sample at a lower rate in production
    replaysSessionSampleRate: 0.1,

    // Define how likely Replay events are sampled when an error occurs.
    replaysOnErrorSampleRate: 1.0,

    // Setting this option to true will print useful information to the console while you're setting up Sentry.
    debug: false,
  });
}
