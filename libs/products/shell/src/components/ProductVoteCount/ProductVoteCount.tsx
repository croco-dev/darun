'use client';

import { cn, focusRingClassName, RotateCw } from '@darun/ui';
import { useTranslations } from 'next-intl';
import { VoteCountBadge } from '../../uis';
import { useProductVoteCount } from './useProductVoteCount';

type VoteCountRetryProps = { loading: boolean; retry: () => void; compact?: boolean };

export function VoteCountRetry({ loading, retry, compact = false }: VoteCountRetryProps) {
  const t = useTranslations('ProductDetail.voteCount');
  const message = t('failed');
  const actionLabel = loading ? t('retrying') : t('retry');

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
          className={`${focusRingClassName} relative z-10 -my-2 inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground`}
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
        className={`${focusRingClassName} inline-flex min-h-10 items-center rounded px-2 font-semibold text-foreground underline`}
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
  hideZero = false,
}: {
  slug: string;
  count: number | null;
  compact?: boolean;
  /** Cards leave out a count nobody has added to yet; the live count reappears after the first vote. */
  hideZero?: boolean;
}) {
  const read = useProductVoteCount(slug, count);
  const hidden = hideZero && read.count === 0 && !read.unavailable;
  return (
    <div className={cn('flex items-center', compact ? 'gap-0.5' : 'flex-wrap gap-2')}>
      {!hidden && <VoteCountBadge count={read.count ?? null} />}
      {read.unavailable && <VoteCountRetry loading={read.loading} retry={read.retry} compact={compact} />}
    </div>
  );
}
