'use client';

import { cn, focusRingClassName } from '@darun/ui';
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

/** Less frequent tools stay one click away without taking a row on the page. */
export function AdminMoreMenu({ label, children }: { label: string; children: ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);
  // A closed menu hides its items, so focus inside it moves to the trigger before closing.
  // Dialogs opened from an item then record the trigger as the element to return focus to.
  const close = () => {
    const details = menu.current;
    if (!details) return;
    if (details.contains(document.activeElement)) details.querySelector('summary')?.focus();
    details.open = false;
  };

  return (
    <details
      ref={menu}
      className="relative"
      onKeyDown={event => {
        if (event.key !== 'Escape' || !menu.current?.open) return;
        close();
      }}
    >
      <summary
        aria-label={label}
        className={cn(
          'inline-flex h-10 w-10 xl:h-9 xl:w-9 cursor-pointer list-none items-center justify-center rounded-lg text-muted-foreground hover:bg-dark-100 hover:text-foreground [&::-webkit-details-marker]:hidden',
          focusRingClassName
        )}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </summary>
      <div
        className="absolute right-0 top-full z-30 mt-1 flex min-w-44 flex-col items-stretch rounded-lg border border-border bg-background p-1 shadow-elevated"
        onClick={event => {
          if ((event.target as HTMLElement).closest('button')) close();
        }}
      >
        {children}
      </div>
    </details>
  );
}

export function AdminMoreMenuItem({
  tone,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'danger' }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'flex min-h-10 xl:min-h-9 w-full items-center whitespace-nowrap rounded-md px-3 text-left text-sm hover:bg-dark-100 disabled:cursor-not-allowed disabled:text-dark-400',
        tone === 'danger' ? 'text-destructive' : 'text-foreground',
        focusRingClassName,
        className
      )}
    />
  );
}
