'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';

const historyField = 'darunExpandedList';

interface ExpandedList<Page> {
  list: string;
  firstCursor: string;
  pages: Page[];
  rowCount: number;
  scrollY: number;
}

function readEntry<Page>(): ExpandedList<Page> | undefined {
  return (window.history.state as Record<string, ExpandedList<Page>> | null)?.[historyField];
}

function writeEntry<Page>(entry: ExpandedList<Page>) {
  window.history.replaceState({ ...window.history.state, [historyField]: entry }, '');
}

/**
 * Keeps the pages a visitor added to a list in the browser history entry. Going back shows them again where the visitor
 * left; a new visit gets a new entry, so it starts at the first page.
 */
export function useExpandedList<Page>({
  list,
  firstCursor,
  rowCount,
  restore,
}: {
  list: string;
  /** Cursor that ends the first page. Saved pages only continue a first page that still ends there. */
  firstCursor: string | null | undefined;
  rowCount: number;
  restore: (pages: Page[]) => void;
}) {
  const returning = useRef<{ rowCount: number; scrollY: number }>(undefined);
  const first = useRef({ list, cursor: firstCursor, restore });

  // The router writes the new entry before layout effects run; during render the previous entry is still current.
  useLayoutEffect(() => {
    const entry = readEntry<Page>();
    if (entry?.list !== first.current.list || entry.firstCursor !== first.current.cursor) return;
    returning.current = { rowCount: entry.rowCount, scrollY: entry.scrollY };
    first.current.restore(entry.pages);
  }, []);

  useLayoutEffect(() => {
    if (!returning.current || rowCount < returning.current.rowCount) return;
    window.scrollTo(0, returning.current.scrollY);
    returning.current = undefined;
  }, [rowCount]);

  useEffect(() => {
    const rememberPosition = () => {
      const entry = readEntry<Page>();
      if (entry?.list === first.current.list) writeEntry({ ...entry, scrollY: window.scrollY });
    };
    document.addEventListener('click', rememberPosition, true);
    return () => document.removeEventListener('click', rememberPosition, true);
  }, []);

  return (page: Page, shownCount: number) => {
    const { cursor } = first.current;
    if (!cursor) return;
    const entry = readEntry<Page>();
    const pages = entry?.list === list && entry.firstCursor === cursor ? entry.pages : [];
    writeEntry({
      list,
      firstCursor: cursor,
      pages: [...pages, page],
      rowCount: shownCount,
      scrollY: window.scrollY,
    });
  };
}
