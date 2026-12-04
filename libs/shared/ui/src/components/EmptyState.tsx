import { ReactNode } from 'react';

import { cn } from '../lib/utils';

const sizeClassNames = {
  sm: { root: 'gap-1 px-4 py-6', tile: 'mb-2 h-10 w-10 rounded-xl' },
  md: { root: 'min-h-52 gap-1 p-8', tile: 'mb-3 h-12 w-12 rounded-2xl' },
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
  titleAs: Title = 'h3',
  className,
}: EmptyStateProps) {
  const sizes = sizeClassNames[size];
  return (
    <div className={cn('flex flex-col items-center justify-center text-center', sizes.root, className)}>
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
      <Title className="text-sm font-semibold text-foreground break-words [word-break:keep-all]">{title}</Title>
      {description && (
        <p className="max-w-md text-sm text-muted-foreground break-words [word-break:keep-all]">{description}</p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
