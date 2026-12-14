'use client';

import { AlertTriangle, Button, RefreshCw } from '@darun/ui';
import { Link } from '@darun/utils-router';

export function RouteErrorView({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-4 px-4 py-16 text-center md:py-24">
      <div
        aria-hidden="true"
        className="flex h-12 w-12 items-center justify-center rounded-2xl border border-destructive-border bg-destructive-subtle text-destructive"
      >
        <AlertTriangle size={22} />
      </div>
      <div className="flex max-w-md flex-col gap-1.5">
        <h1 className="text-lg font-bold text-foreground break-words [word-break:keep-all]">
          페이지를 불러오지 못했어요.
        </h1>
        <p className="text-sm text-muted-foreground break-words [word-break:keep-all]">
          다시 시도하거나 홈에서 다른 화면을 둘러보세요.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button
          type="button"
          variant="contained"
          color="primary"
          size="md"
          onClick={onRetry}
          className="min-h-11 gap-1.5"
        >
          <RefreshCw size={16} className="shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">다시 시도</span>
        </Button>
        <Button as={Link} href="/" variant="shadow" color="secondary" size="md" className="min-h-11">
          <span className="whitespace-nowrap">홈으로</span>
        </Button>
      </div>
    </div>
  );
}
