'use client';

import { useApolloClient } from '@apollo/client/react';
import { Button, ContentArea, PageHeading } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import * as Sentry from '@sentry/nextjs';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Link } from '../../i18n/navigation';

// Route error boundaries share one page: a heading, a retry of the failed segment, and a way home.
export function RouteErrorView({
  error,
  retry,
  title,
  description,
  testId,
}: {
  error: Error & { digest?: string };
  retry: () => void;
  title: string;
  description: string;
  testId?: string;
}) {
  const common = useTranslations('Common');
  const client = useApolloClient();
  const [isRefetching, setIsRefetching] = useState(false);
  const [isRestoring, startRestoring] = useTransition();
  const isRetrying = isRefetching || isRestoring;
  const refetchStarted = useRef(false);
  const isShown = useRef(false);

  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
    };
  }, []);

  const retryRoute = async () => {
    if (refetchStarted.current) return;
    const failedQueries = [...client.getObservableQueries()].filter(query => query.getCurrentResult().error);
    if (failedQueries.length > 0) {
      refetchStarted.current = true;
      setIsRefetching(true);
      // Apollo keeps a failed suspense query for 30 seconds, so the page would throw the same error again.
      await Promise.allSettled(failedQueries.map(query => query.refetch()));
      // Next's retry refreshes the current route, which is another page once the visitor has left this one.
      if (!isShown.current) return;
      refetchStarted.current = false;
      setIsRefetching(false);
    }
    startRestoring(retry);
  };

  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <Layout>
      <main data-testid={testId} className="flex min-h-[calc(100vh-4rem)] w-full flex-col justify-center">
        <ContentArea className="flex items-center justify-center py-16 md:py-24">
          <div className="flex w-full max-w-lg flex-col items-start gap-6">
            <PageHeading size="sm" title={title} subtitle={description} />
            <div className="flex flex-wrap items-center gap-3">
              <Button
                onClick={retryRoute}
                disabled={isRetrying}
                aria-busy={isRetrying}
                variant="shadow"
                color="primary"
                size="md"
              >
                <span className="whitespace-nowrap">{common('retry')}</span>
              </Button>
              <Button as={Link} href="/" variant="shadow" color="secondary" size="md">
                <span className="whitespace-nowrap">{common('goHome')}</span>
              </Button>
            </div>
            {process.env.NODE_ENV === 'development' && (
              <div className="mt-4 max-h-60 w-full overflow-y-auto rounded-card border border-border bg-muted p-4 text-left font-mono text-xs text-foreground">
                <p className="mb-2 font-bold text-destructive">
                  {error.name}: {error.message}
                </p>
                <pre className="overflow-x-auto text-2xs leading-normal">{error.stack}</pre>
                {error.digest && <p className="mt-2 text-muted-foreground">Digest: {error.digest}</p>}
              </div>
            )}
          </div>
        </ContentArea>
      </main>
    </Layout>
  );
}
