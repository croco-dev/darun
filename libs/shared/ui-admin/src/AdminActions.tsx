import { cn } from '@darun/ui';
import { ReactNode } from 'react';

type AdminActionsProps = {
  children: ReactNode;
  className?: string;
  /** Keeps the row at the bottom of the scrolling page. Bleeds to the edges of an `AdminSectionBody`. */
  sticky?: boolean;
  /** Submit failure shown right above the buttons until the next attempt clears it. */
  error?: ReactNode;
  /** One short line about the buttons (why saving is off, last change). It sits above them so a narrow row stays one line. */
  note?: ReactNode;
};

export function AdminActions({ children, className, sticky = false, error, note }: AdminActionsProps) {
  const buttons = <div className="flex flex-wrap items-center justify-end gap-3">{children}</div>;
  if (!sticky && !error && !note) {
    return <div className={cn('flex flex-wrap items-center justify-end gap-3 pt-4', className)}>{children}</div>;
  }
  return (
    <div
      className={cn(
        'flex flex-col gap-3 pt-4',
        sticky &&
          'sticky bottom-0 z-10 -mx-5 -mb-4 mt-2 rounded-b-card border-t border-border bg-background/95 px-5 py-3 backdrop-blur-sm motion-reduce:backdrop-blur-none',
        className
      )}
    >
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive-border bg-destructive-subtle px-3 py-2 text-sm text-destructive break-words break-keep"
        >
          {error}
        </p>
      )}
      {note && <div className="text-right text-xs text-muted-foreground break-words break-keep">{note}</div>}
      {buttons}
    </div>
  );
}
