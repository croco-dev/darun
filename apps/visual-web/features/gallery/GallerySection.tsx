import { ArrowRight, cn, focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { type ReactNode, useId } from 'react';

export function GallerySection({
  title,
  count,
  shownCount,
  moreHref,
  moreLabel = '전체 보기',
  className,
  children,
}: {
  title: string;
  count?: number;
  /** How many of `count` the section already shows; '전체 보기' appears only when there are more. */
  shownCount?: number;
  moreHref?: string;
  moreLabel?: string;
  className?: string;
  children: ReactNode;
}) {
  const headingId = useId();
  const hasMore = count === undefined || (count > 0 && (shownCount === undefined || count > shownCount));
  return (
    <section aria-labelledby={headingId} className={cn('flex flex-col gap-4', className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 id={headingId} className="text-lg font-bold tracking-tight text-foreground">
          {title}
          {count !== undefined && (
            <span className="ml-1.5 text-sm font-medium text-muted-foreground tabular-nums">{count}</span>
          )}
        </h2>
        {moreHref && hasMore && (
          <Link
            href={moreHref}
            className={cn(
              'inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground',
              focusRingClassName
            )}
          >
            {moreLabel}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
