'use client';

import './globals.css';

import { Button } from '@darun/ui';
import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="ko">
      <body className="flex min-h-screen flex-col items-center justify-center bg-background p-6 font-sans text-foreground antialiased">
        <main role="main" className="flex w-full max-w-md flex-col items-start gap-6">
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground [word-break:keep-all]">
              심각한 오류가 발생했습니다
              <span className="mt-1 block text-base font-normal text-muted-foreground">
                An unexpected error occurred
              </span>
            </h1>
            <p className="text-base leading-relaxed text-muted-foreground [word-break:keep-all]">
              애플리케이션을 로드하는 중 오류가 발생했습니다. 페이지를 새로고침하거나 다시 시도해주세요.
              <span className="mt-1 block text-sm">
                An error occurred while loading the application. Please refresh or try again.
              </span>
            </p>
          </div>

          {process.env.NODE_ENV === 'development' && error.message && (
            <div className="w-full max-h-60 overflow-y-auto rounded-xl border border-dark-200 bg-surface-100 p-4 text-left font-mono text-xs text-dark-700">
              <p className="mb-2 font-bold text-cherry-700">Error Details (Development Only):</p>
              <p className="break-all whitespace-pre-wrap">{error.message}</p>
              {error.digest && <p className="mt-2 text-dark-400">Digest: {error.digest}</p>}
            </div>
          )}

          <div className="flex items-center gap-3">
            <Button
              onClick={() => reset()}
              variant="shadow"
              color="primary"
              size="md"
              className="motion-reduce:transform-none motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
            >
              <span className="whitespace-nowrap">다시 시도 / Try again</span>
            </Button>
          </div>
        </main>
      </body>
    </html>
  );
}
