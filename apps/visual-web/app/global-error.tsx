'use client';

import './globals.css';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';
import { RouteErrorView } from './RouteErrorView';

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="ko">
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <RouteErrorView onRetry={retry} />
      </body>
    </html>
  );
}
