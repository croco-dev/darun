'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';
import { RouteErrorView } from './RouteErrorView';
import { VisualLayout } from './VisualLayout';

// Pages render VisualLayout themselves, so the boundary keeps the header and nav by rendering it too.
export default function RouteError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <VisualLayout>
      <RouteErrorView onRetry={retry} />
    </VisualLayout>
  );
}
