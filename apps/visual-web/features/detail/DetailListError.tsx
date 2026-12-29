'use client';

import { Button, EmptyState } from '@darun/ui';

type DetailListErrorProps = Readonly<{
  message: string;
  retryLabel: string;
  retrying: boolean;
  onRetry: () => void;
}>;

/** Stays in place while the list is requested again, so the pressed button keeps the focus. */
export function DetailListError({ message, retryLabel, retrying, onRetry }: DetailListErrorProps) {
  return (
    <EmptyState
      tone="error"
      title={retrying ? '다시 불러오는 중이에요.' : message}
      action={
        <Button
          type="button"
          variant="shadow"
          color="secondary"
          size="sm"
          aria-disabled={retrying}
          onClick={() => {
            if (!retrying) onRetry();
          }}
          className="min-h-11"
        >
          {retryLabel}
        </Button>
      }
    />
  );
}
