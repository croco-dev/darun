import { ReactNode } from 'react';

import { cn } from '../lib/utils';

const sizeClassNames = {
  sm: { root: 'items-center justify-center gap-1 px-4 py-6 text-center', tile: 'mb-2 h-10 w-10 rounded-xl' },
  md: { root: 'min-h-52 items-center justify-center gap-1 p-8 text-center', tile: 'mb-3 h-12 w-12 rounded-2xl' },
  /** One quiet line in place of the missing content, for sections inside a page. */
  inline: { root: 'items-start gap-1 text-left', tile: 'mb-1 h-8 w-8 rounded-lg' },
} as const;

/**
 * `error` draws content that failed to load as one bordered panel, with the message and its retry action on one line,
 * whatever the size. The message is announced as an alert.
 */
const errorRootClassName =
  'flex-row flex-wrap items-center justify-start gap-x-4 gap-y-2 rounded-card-lg border border-border bg-muted px-4 py-4 text-left sm:px-5';

export type EmptyStateProps = {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  size?: keyof typeof sizeClassNames;
  tone?: 'default' | 'error';
  titleAs?: 'h2' | 'h3' | 'p';
  className?: string;
};

export function EmptyState({
  title,
  description,
  icon,
  action,
  size = 'md',
  tone = 'default',
  titleAs,
  className,
}: EmptyStateProps) {
  const sizes = sizeClassNames[size];
  const error = tone === 'error';
  const inline = size === 'inline';
  const Title = titleAs ?? (inline || error ? 'p' : 'h3');
  const message = (
    <>
      <Title
        role={error ? 'alert' : undefined}
        className={cn(
          'text-sm break-words [word-break:keep-all]',
          error ? 'font-medium text-foreground' : inline ? 'text-muted-foreground' : 'font-semibold text-foreground'
        )}
      >
        {title}
      </Title>
      {description && (
        <p className="max-w-md text-sm text-muted-foreground break-words [word-break:keep-all]">{description}</p>
      )}
    </>
  );
  return (
    <div className={cn('flex flex-col', error ? errorRootClassName : sizes.root, className)}>
      {icon && (
        <div
          aria-hidden="true"
          className={cn(
            'flex shrink-0 items-center justify-center border border-border bg-muted text-muted-foreground shadow-2xs',
            sizes.tile
          )}
        >
          {icon}
        </div>
      )}
      {error ? <div className="flex min-w-0 flex-1 flex-col gap-1">{message}</div> : message}
      {action && <div className={error ? 'shrink-0' : inline ? 'mt-2' : 'mt-3'}>{action}</div>}
    </div>
  );
}
