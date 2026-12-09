'use client';

import { Button, EmptyState, ImageOff, RefreshCw } from '@darun/ui';

export function DetailError({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <div role="alert">
      <EmptyState
        icon={<ImageOff size={22} />}
        title={title}
        description="잠시 후 다시 시도해 주세요."
        titleAs="p"
        className="rounded-2xl bg-muted"
        action={
          <Button
            type="button"
            variant="contained"
            color="primary"
            size="sm"
            onClick={onRetry}
            className="min-h-11 active:scale-[0.98] motion-reduce:transform-none"
          >
            <RefreshCw size={16} className="shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">다시 시도</span>
          </Button>
        }
      />
    </div>
  );
}
