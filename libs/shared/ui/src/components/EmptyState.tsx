import { ReactNode } from 'react';

import { cn } from '../lib/utils';

const sizeClassNames = {
  sm: { root: 'items-center justify-center gap-1 px-4 py-6 text-center', tile: 'mb-2 h-10 w-10 rounded-xl' },
  md: { root: 'min-h-52 items-center justify-center gap-1 p-8 text-center', tile: 'mb-3 h-12 w-12 rounded-2xl' },
  /** One quiet line in place of the missing content, for sections inside a page. */
  inline: { root: 'items-start gap-1 text-left', tile: 'mb-1 h-8 w-8 rounded-lg' },
} as const;

export type EmptyStateProps = {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  size?: keyof typeof sizeClassNames;
  titleAs?: 'h2' | 'h3' | 'p';
  className?: string;
};

export function EmptyState({
  title,
  description,
  icon,
  action,
  size = 'md',
  titleAs: Title = size === 'inline' ? 'p' : 'h3',
  className,
}: EmptyStateProps) {
  const sizes = sizeClassNames[size];
  const inline = size === 'inline';
  return (
    <div className={cn('flex flex-col', sizes.root, className)}>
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
      <Title
        className={cn(
          'text-sm break-words [word-break:keep-all]',
          inline ? 'text-muted-foreground' : 'font-semibold text-foreground'
        )}
      >
        {title}
      </Title>
      {description && (
        <p className="max-w-md text-sm text-muted-foreground break-words [word-break:keep-all]">{description}</p>
      )}
      {action && <div className={inline ? 'mt-1' : 'mt-3'}>{action}</div>}
    </div>
  );
}
