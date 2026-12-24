'use client';

import { type TouchEvent, useEffect, useRef } from 'react';

type Navigation = {
  onPrevious?: (() => void) | null;
  onNext?: (() => void) | null;
};

function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

/**
 * ←/→ move between steps or screens. Keys stay with the page while another modal is open,
 * except the dialog named by `allowedDialogLabelledBy` (the viewer that shows the same item).
 */
export function useArrowKeyNavigation({
  onPrevious,
  onNext,
  allowedDialogLabelledBy,
}: Navigation & { allowedDialogLabelledBy?: string }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.shiftKey || isTypingTarget(event.target)) return;
      const otherModal = allowedDialogLabelledBy
        ? `dialog:modal:not([aria-labelledby="${allowedDialogLabelledBy}"])`
        : 'dialog:modal';
      if (document.querySelector(otherModal)) return;
      const move = event.key === 'ArrowLeft' ? onPrevious : onNext;
      if (!move) return;
      event.preventDefault();
      move();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onPrevious, onNext, allowedDialogLabelledBy]);
}

const SWIPE_DISTANCE = 48;

/** A horizontal swipe moves like the arrow keys; vertical scrolling is left to the page. */
export function useSwipeNavigation({ onPrevious, onNext }: Navigation) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (event: TouchEvent) => {
      const touch = event.touches[0];
      // On a page zoomed in by pinching, one finger moves around the picture.
      const zoomed = (window.visualViewport?.scale ?? 1) > 1.01;
      start.current = event.touches.length === 1 && touch && !zoomed ? { x: touch.clientX, y: touch.clientY } : null;
    },
    onTouchEnd: (event: TouchEvent) => {
      const origin = start.current;
      start.current = null;
      const touch = event.changedTouches[0];
      if (!origin || !touch) return;
      const dx = touch.clientX - origin.x;
      const dy = touch.clientY - origin.y;
      if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      (dx > 0 ? onPrevious : onNext)?.();
    },
    onTouchCancel: () => {
      start.current = null;
    },
  };
}
