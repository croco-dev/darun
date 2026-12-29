'use client';

import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AdminConfirmDialog } from './AdminConfirmDialog';

/** A function is read when the user tries to leave, so uncontrolled forms that do not re-render still count. */
export type UnsavedChanges = boolean | (() => boolean);

// A confirmed click leaves the whole page, so every other guard on it lets the same click through.
let confirmedControl: HTMLElement | null = null;

function hasChanges(unsaved: UnsavedChanges) {
  return typeof unsaved === 'function' ? unsaved() : unsaved;
}

function findLeavingControl(event: MouseEvent): HTMLElement | null {
  if (event.defaultPrevented || event.button !== 0) return null;
  const button = event.target instanceof Element ? event.target.closest('button[data-leaves-page]') : null;
  if (button instanceof HTMLButtonElement) return button;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (!(anchor instanceof HTMLAnchorElement)) return null;
  if ((anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return null;
  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  if (url.pathname === window.location.pathname && url.search === window.location.search) return null;
  return anchor;
}

/**
 * Asks before a reload, tab close, in-app link click, or `data-leaves-page` button click drops unsaved input.
 * The marked button's handler must skip a prevented click, as the router's link handler does.
 * Browser back/forward is not intercepted: the App Router has no way to cancel a history pop.
 * Render the returned element so the confirmation can open.
 */
export function useUnsavedChangesGuard(unsaved: UnsavedChanges): ReactNode {
  const unsavedRef = useRef(unsaved);
  const [pendingControl, setPendingControl] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    unsavedRef.current = unsaved;
  });

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasChanges(unsavedRef.current)) return;
      event.preventDefault();
      // Older browsers show the prompt only when returnValue is set.
      event.returnValue = '';
    };
    // Capture runs before the router's link handler, which skips navigation once the event is prevented.
    const handleClick = (event: MouseEvent) => {
      const control = findLeavingControl(event);
      if (!control || control === confirmedControl || !hasChanges(unsavedRef.current)) return;
      event.preventDefault();
      setPendingControl(control);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('click', handleClick, true);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('click', handleClick, true);
    };
  }, []);

  return (
    <AdminConfirmDialog
      opened={pendingControl !== null}
      title="저장하지 않고 나갈까요?"
      confirmLabel="저장하지 않고 나가기"
      cancelLabel="계속 수정"
      onConfirm={() => {
        const control = pendingControl;
        setPendingControl(null);
        if (!control) return;
        if (!control.isConnected && control instanceof HTMLAnchorElement) {
          window.location.assign(control.href);
          return;
        }
        // Replaying the click keeps the control's own handling, such as closing the mobile menu.
        confirmedControl = control;
        try {
          control.click();
        } finally {
          confirmedControl = null;
        }
      }}
      onCancel={() => setPendingControl(null)}
    >
      <p>입력한 내용을 저장하지 않았습니다. 나가면 입력한 내용이 사라집니다.</p>
    </AdminConfirmDialog>
  );
}

/** For forms whose state is only reachable inside a render prop, where a hook cannot be called. */
export function UnsavedChangesGuard({ unsaved }: { unsaved: UnsavedChanges }) {
  return useUnsavedChangesGuard(unsaved);
}

/**
 * Asks before an action inside the page, such as closing a dialog, drops unsaved input, and guards leaving the page too.
 * Wrap only actions that give up the input; a successful save closes directly.
 * Render `discardGuard` after the dialog it protects so the confirmation opens above it.
 */
export function useDiscardConfirmation(
  unsaved: UnsavedChanges,
  {
    title = '저장하지 않고 닫을까요?',
    message = '입력한 내용을 저장하지 않았습니다. 닫으면 입력한 내용이 사라집니다.',
  }: { title?: string; message?: string } = {}
): { confirmDiscard: (discard: () => void) => void; discardGuard: ReactNode } {
  const leaveGuard = useUnsavedChangesGuard(unsaved);
  const [pendingDiscard, setPendingDiscard] = useState<{ run: () => void } | null>(null);

  return {
    confirmDiscard: discard => {
      if (hasChanges(unsaved)) setPendingDiscard({ run: discard });
      else discard();
    },
    discardGuard: (
      <>
        {leaveGuard}
        <AdminConfirmDialog
          opened={pendingDiscard !== null}
          title={title}
          confirmLabel="변경 내용 버리기"
          cancelLabel="계속 수정"
          onConfirm={() => {
            // The dialog restores focus as it closes, so it closes first to let the discard move focus elsewhere.
            flushSync(() => setPendingDiscard(null));
            pendingDiscard?.run();
          }}
          onCancel={() => setPendingDiscard(null)}
        >
          <p>{message}</p>
        </AdminConfirmDialog>
      </>
    ),
  };
}
