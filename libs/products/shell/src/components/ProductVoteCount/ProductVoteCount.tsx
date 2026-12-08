'use client';

import { RotateCw, cn } from '@darun/ui';
import { useLocale } from 'next-intl';
import { VoteCountBadge } from '../../uis';
import { useProductVoteCount } from './useProductVoteCount';

type VoteCountRetryProps = { loading: boolean; retry: () => void; compact?: boolean };

export function VoteCountRetry({ loading, retry, compact = false }: VoteCountRetryProps) {
  const en = useLocale() === 'en';
  const message = en ? 'Vote count unavailable.' : '추천 수를 불러오지 못했습니다.';
  const actionLabel = loading
    ? en
      ? 'Loading votes…'
      : '추천 수 불러오는 중…'
    : en
      ? 'Retry vote count'
      : '추천 수 다시 조회';

  if (compact) {
    // Cards keep a single-line footer, so the explanation lives in the accessible name and tooltip.
    return (
      <span className="inline-flex items-center">
        <span role="status" className="sr-only">
          {message}
        </span>
        <button
          type="button"
          onClick={retry}
          aria-disabled={loading}
          aria-busy={loading}
          aria-label={actionLabel}
          title={`${message} ${actionLabel}`}
          className="relative z-10 -my-2 inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <RotateCw
            size={14}
            aria-hidden="true"
            className={cn('shrink-0', loading && 'animate-spin motion-reduce:animate-none')}
          />
        </button>
      </span>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground" role="status">
      <span>{message}</span>
      <button
        type="button"
        onClick={retry}
        aria-disabled={loading}
        aria-busy={loading}
        className="inline-flex min-h-10 items-center rounded px-2 font-semibold text-foreground underline focus-visible:outline focus-visible:outline-2"
      >
        {actionLabel}
      </button>
    </span>
  );
}

export function ProductVoteCount({
  slug,
  count,
  compact = false,
}: {
  slug: string;
  count: number | null;
  compact?: boolean;
}) {
  const read = useProductVoteCount(slug, count);
  return (
    <div className={cn('flex items-center', compact ? 'gap-0.5' : 'flex-wrap gap-2')}>
      <VoteCountBadge count={read.count ?? null} />
      {read.unavailable && <VoteCountRetry loading={read.loading} retry={read.retry} compact={compact} />}
    </div>
  );
}
