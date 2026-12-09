'use client';

import { Button } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import * as Sentry from '@sentry/nextjs';
import { useParams } from 'next/navigation';
import { useEffect, useTransition } from 'react';
import { Link } from '../../../i18n/navigation';

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const params = useParams();
  const [isRetrying, startRetry] = useTransition();
  const isKo = params?.locale === 'ko';

  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  const isDev = process.env.NODE_ENV === 'development';

  return (
    <Layout>
      <main className="flex min-h-[70vh] flex-col justify-center p-6" data-testid="error-search">
        <div className="mx-auto flex w-full max-w-lg flex-col items-start gap-6">
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground [word-break:keep-all] sm:text-3xl">
              {isKo ? '검색 중 문제가 발생했습니다' : 'Error searching products'}
            </h1>
            <p className="max-w-md text-base leading-relaxed text-muted-foreground [word-break:keep-all]">
              {isKo
                ? '검색 결과를 불러오는 중 일시적인 오류가 발생했습니다. 잠시 후 다시 시도해주세요.'
                : 'An error occurred while loading search results. Please try again shortly.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              onClick={() => startRetry(retry)}
              disabled={isRetrying}
              aria-busy={isRetrying}
              variant="shadow"
              color="primary"
              size="md"
              className="motion-reduce:transform-none motion-reduce:transition-none"
            >
              <span className="whitespace-nowrap">{isKo ? '다시 시도' : 'Try again'}</span>
            </Button>
            <Link
              href="/"
              className="rounded-xl motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2"
            >
              <Button
                as="span"
                variant="shadow"
                color="secondary"
                size="md"
                className="motion-reduce:transform-none motion-reduce:transition-none"
              >
                <span className="whitespace-nowrap">{isKo ? '홈으로 이동' : 'Go to Home'}</span>
              </Button>
            </Link>
          </div>

          {isDev && (
            <div className="mt-4 w-full max-h-60 overflow-y-auto rounded-card border border-border bg-muted p-4 text-left font-mono text-xs text-foreground">
              <p className="mb-2 font-bold text-destructive">
                {error.name}: {error.message}
              </p>
              <pre className="overflow-x-auto text-2xs leading-normal">{error.stack}</pre>
              {error.digest && <p className="mt-2 text-muted-foreground">Digest: {error.digest}</p>}
            </div>
          )}
        </div>
      </main>
    </Layout>
  );
}
