'use client';

import { setPopStateInterceptor } from '@/utils/popstate-interceptor';
import { useEffect, useRef } from 'react';
import { describeUnsavedDrafts, discardUnsavedDrafts } from './unsaved-memos';

/** Asks before unsaved input is dropped, and drops it when the admin agrees to leave. */
function confirmLeaving() {
  const drafts = describeUnsavedDrafts();
  if (!drafts) return true;
  if (!window.confirm(`저장하지 않은 ${drafts}가 있습니다. 이동하면 입력한 내용이 사라집니다. 이동할까요?`)) {
    return false;
  }
  discardUnsavedDrafts();
  return true;
}

export function UnsavedMemoGuard() {
  const shownEntry = useRef<{ url: URL; state: unknown } | null>(null);

  // During popstate the address and state are already the destination's, so the shown ones are kept after each render.
  useEffect(() => {
    shownEntry.current = { url: new URL(window.location.href), state: window.history.state };
  });

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (describeUnsavedDrafts()) event.preventDefault();
    };
    // Client-side Link navigation does not fire beforeunload, so links are checked before Next handles them.
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest('a[href]');
      if (!anchor || anchor.getAttribute('target') === '_blank') return;
      if (anchor.getAttribute('href')?.startsWith('#')) return;
      if (confirmLeaving()) return;
      event.preventDefault();
      event.stopPropagation();
    };
    // Back and forward cannot be cancelled, so staying hides the move from the router and puts the shown address back
    // on top of the history.
    const onPopState = (event: PopStateEvent) => {
      const shown = shownEntry.current;
      if (!shown) return;
      const { pathname, search } = window.location;
      if (pathname === shown.url.pathname && search === shown.url.search) return;
      if (confirmLeaving()) return;
      event.stopImmediatePropagation();
      window.history.pushState(shown.state, '', shown.url);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    setPopStateInterceptor(onPopState);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
      setPopStateInterceptor(null);
      discardUnsavedDrafts();
    };
  }, []);

  return null;
}
