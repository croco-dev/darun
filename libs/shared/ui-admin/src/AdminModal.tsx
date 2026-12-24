'use client';

import { X, cn, focusRingClassName, lockBodyScroll } from '@darun/ui';
import { createContext, ReactNode, useEffect, useEffectEvent, useId, useRef, useState } from 'react';

export const AdminModalOpenContext = createContext(true);

// Every open modal listens on document, so only the most recently opened one may react to Escape and Tab.
const openModalStack: symbol[] = [];

export type AdminModalProps = {
  opened: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  className?: string;
  maxWidth?: string;
};

export function AdminModal({ opened, onClose, title, children, className, maxWidth = 'max-w-lg' }: AdminModalProps) {
  const modalContentRef = useRef<HTMLDivElement | null>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);
  const mouseDownOnBackdropRef = useRef(false);
  const [hasOpened, setHasOpened] = useState(opened);
  if (opened && !hasOpened) setHasOpened(true);
  const titleId = useId();
  const [stackToken] = useState(() => Symbol('admin-modal'));

  const handleKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== 'Escape' && e.key !== 'Tab') return;
    if (document.querySelector('dialog:modal')) return;
    if (openModalStack[openModalStack.length - 1] !== stackToken) return;

    if (e.key === 'Escape') {
      if (e.isComposing) return;
      onClose();
      return;
    }

    if (modalContentRef.current) {
      const focusableElements = modalContentRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );

      if (focusableElements.length === 0) {
        e.preventDefault();
        return;
      }

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === firstElement || !modalContentRef.current.contains(document.activeElement)) {
          e.preventDefault();
          lastElement?.focus();
        }
      } else {
        if (document.activeElement === lastElement || !modalContentRef.current.contains(document.activeElement)) {
          e.preventDefault();
          firstElement?.focus();
        }
      }
    }
  });

  useEffect(() => {
    if (!opened) return;

    previousActiveElementRef.current = document.activeElement as HTMLElement | null;
    openModalStack.push(stackToken);
    document.addEventListener('keydown', handleKeyDown);
    const unlockScroll = lockBodyScroll(document.body);

    // Focus the first focusable element inside the modal on next tick unless a child already moved focus inside it.
    const timer = setTimeout(() => {
      if (modalContentRef.current && !modalContentRef.current.contains(document.activeElement)) {
        const firstFocusable = modalContentRef.current.querySelector<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        firstFocusable?.focus();
      }
    }, 0);

    return () => {
      clearTimeout(timer);
      openModalStack.splice(openModalStack.indexOf(stackToken), 1);
      document.removeEventListener('keydown', handleKeyDown);
      unlockScroll();
      previousActiveElementRef.current?.focus();
    };
  }, [opened, stackToken]);

  if (!hasOpened) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      hidden={!opened}
      style={!opened ? { display: 'none' } : undefined}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm transition-opacity"
      onMouseDown={e => {
        mouseDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={e => {
        if (e.target === e.currentTarget && mouseDownOnBackdropRef.current) {
          onClose();
        }
      }}
    >
      <div
        ref={modalContentRef}
        className={cn(
          'relative w-full rounded-2xl border border-border bg-background p-6 shadow-2xl transition-all',
          maxWidth,
          className
        )}
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          {title ? (
            <h2 id={titleId} className="text-lg font-bold text-foreground break-words [word-break:keep-all]">
              {title}
            </h2>
          ) : (
            <div />
          )}
          <button
            type="button"
            onClick={onClose}
            className={cn(
              'flex size-10 pointer-fine:size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground motion-reduce:transition-none',
              focusRingClassName
            )}
            aria-label="닫기"
          >
            <X size={18} aria-hidden="true" className="shrink-0 stroke-[2]" />
          </button>
        </div>
        <div className="max-h-[calc(85vh-8rem)] overflow-y-auto">
          <AdminModalOpenContext value={opened}>{children}</AdminModalOpenContext>
        </div>
      </div>
    </div>
  );
}
