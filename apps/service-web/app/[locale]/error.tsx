'use client';

import { Button, ContentArea } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import * as Sentry from '@sentry/nextjs';
import { useParams } from 'next/navigation';
import { useEffect } from 'react';
import { Link } from '../../i18n/navigation';
import { normalizeLocale } from '../../lib/seo/url';

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const params = useParams();
  const isKo = normalizeLocale(typeof params?.locale === 'string' ? params.locale : '') === 'ko';

  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  const isDev = process.env.NODE_ENV === 'development';

  return (
    <Layout>
      <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col justify-center">
        <ContentArea className="flex items-center justify-center py-16 md:py-24">
          <div className="flex w-full max-w-lg flex-col items-start gap-6">
            <div className="flex flex-col gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-foreground [word-break:keep-all] sm:text-3xl">
                {isKo ? '문제가 발생했습니다' : 'Something went wrong'}
              </h1>
              <p className="max-w-md text-base leading-relaxed text-muted-foreground [word-break:keep-all]">
                {isKo
                  ? '일시적인 오류가 발생했습니다. 잠시 후 다시 시도해주세요.'
                  : 'An unexpected error occurred. Please try again in a moment.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                onClick={retry}
                variant="shadow"
                color="primary"
                size="md"
                className="motion-reduce:transform-none motion-reduce:transition-none"
              >
                <span className="whitespace-nowrap">{isKo ? '다시 시도' : 'Try again'}</span>
              </Button>
              <Link
                href="/"
                className="inline-flex rounded-xl motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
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
              <div className="mt-4 w-full max-h-60 overflow-y-auto rounded-card border border-dark-150 bg-surface-100 p-4 text-left font-mono text-xs text-dark-700">
                <p className="mb-2 font-bold text-cherry-700">
                  {error.name}: {error.message}
                </p>
                <pre className="overflow-x-auto text-2xs leading-normal">{error.stack}</pre>
                {error.digest && <p className="mt-2 text-dark-500">Digest: {error.digest}</p>}
              </div>
            )}
          </div>
        </ContentArea>
      </main>
    </Layout>
  );
}
