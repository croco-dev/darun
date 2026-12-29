'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn, focusRingClassName } from '../lib/utils';

const FOCUSABLE = 'a[href], button:not([disabled])';

type DisclosureMenuProps = {
  /** Content of the button that opens the menu. */
  trigger: ReactNode;
  /** Accessible name of the button, required when `trigger` has no visible text. */
  triggerLabel?: string;
  triggerClassName?: string;
  /** Heading shown above the items while the menu is a bottom sheet. */
  sheetTitle?: string;
  /** Open as a bottom sheet below the `sm` breakpoint instead of a popover under the button. */
  sheetOnMobile?: boolean;
  align?: 'start' | 'end';
  className?: string;
  children: ReactNode;
};

// A disclosure of links and buttons that floats over the page instead of pushing it down.
// Esc, a click outside or moving focus out closes it; Esc and choosing a link or button inside return focus to the button.
export function DisclosureMenu({
  trigger,
  triggerLabel,
  triggerClassName,
  sheetTitle,
  sheetOnMobile = false,
  align = 'end',
  className,
  children,
}: DisclosureMenuProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = (returnFocus = true) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [open]);

  return (
    <div
      ref={rootRef}
      // WebKit focuses the closest focusable ancestor of a pressed button or link. The menu takes that focus itself, so
      // a press inside does not read as focus leaving and close it before the click arrives.
      tabIndex={-1}
      className={cn('relative focus:outline-none', className)}
      onKeyDown={event => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          close();
        }
      }}
      onBlur={event => {
        if (open && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={triggerLabel}
        onClick={() => setOpen(current => !current)}
        className={cn(focusRingClassName, triggerClassName)}
      >
        {trigger}
      </button>
      {open && sheetOnMobile && (
        <div aria-hidden="true" className="fixed inset-0 z-40 bg-foreground/40 sm:hidden" onClick={() => close()} />
      )}
      <div
        ref={panelRef}
        id={panelId}
        hidden={!open}
        onClick={event => {
          if ((event.target as Element).closest('a[href], button')) close();
        }}
        className={cn(
          'z-50 flex flex-col gap-0.5 border border-border bg-background p-1.5 shadow-elevated',
          sheetOnMobile
            ? 'fixed inset-x-0 bottom-0 max-h-[70dvh] overflow-y-auto rounded-t-card-lg pb-[max(0.75rem,env(safe-area-inset-bottom,0.75rem))] sm:absolute sm:inset-x-auto sm:bottom-auto sm:top-full sm:mt-2 sm:max-h-96 sm:w-80 sm:rounded-card sm:pb-1.5'
            : 'absolute top-full mt-2 w-max max-w-[min(20rem,calc(100vw-2rem))] rounded-card',
          align === 'end' ? 'sm:right-0' : 'sm:left-0',
          !sheetOnMobile && (align === 'end' ? 'right-0' : 'left-0')
        )}
      >
        {sheetTitle && (
          <p
            className={cn(
              'px-2.5 pt-1.5 pb-1 text-xs font-semibold text-muted-foreground',
              !sheetOnMobile && 'sr-only'
            )}
          >
            {sheetTitle}
          </p>
        )}
        {children}
      </div>
    </div>
  );
}
