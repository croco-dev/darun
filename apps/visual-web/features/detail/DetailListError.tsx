'use client';

import { Button } from '@darun/ui';

type DetailListErrorProps = Readonly<{
  message: string;
  retryLabel: string;
  retrying: boolean;
  onRetry: () => void;
}>;

/** Stays in place while the list is requested again, so the pressed button keeps the focus. */
export function DetailListError({ message, retryLabel, retrying, onRetry }: DetailListErrorProps) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl bg-muted p-6 text-center text-sm text-muted-foreground">
      <p role={retrying ? 'status' : 'alert'}>{retrying ? '다시 불러오는 중이에요.' : message}</p>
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
    </div>
  );
}
