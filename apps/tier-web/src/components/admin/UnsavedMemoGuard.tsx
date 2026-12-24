'use client';

import { useEffect } from 'react';
import { countUnsavedMemos, discardUnsavedMemos, unsavedMemoLeaveMessage } from './unsaved-memos';

export function UnsavedMemoGuard() {
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (countUnsavedMemos() > 0) event.preventDefault();
    };
    // Client-side Link navigation does not fire beforeunload, so links are checked before Next handles them.
    const onClick = (event: MouseEvent) => {
      const count = countUnsavedMemos();
      if (count === 0 || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest('a[href]');
      if (!anchor || anchor.getAttribute('target') === '_blank') return;
      if (anchor.getAttribute('href')?.startsWith('#')) return;
      if (window.confirm(unsavedMemoLeaveMessage(count))) {
        discardUnsavedMemos();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
      discardUnsavedMemos();
    };
  }, []);

  return null;
}
