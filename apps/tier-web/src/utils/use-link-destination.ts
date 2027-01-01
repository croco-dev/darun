import { useSearchParams } from '@darun/utils-router';
import { useEffect, useState } from 'react';

/** One query can be spelled in several ways; opening another spelling never changes the page. */
function isCurrentAddress({ origin, pathname, searchParams }: URL) {
  const current = new URL(window.location.href);
  return (
    origin === current.origin &&
    pathname === current.pathname &&
    searchParams.toString() === current.searchParams.toString()
  );
}

/**
 * The page a clicked link is opening, or `null` once it has opened. The address stays on the previous page until then,
 * and writing to it cancels the navigation. `page` is an object from the server, new each time a page is fetched, so a
 * navigation also ends when another one to the same address takes its place.
 */
export function useLinkDestination(page: object) {
  const searchParams = useSearchParams().toString();
  const [navigation, setNavigation] = useState<{ from: string; to: URL } | null>(null);
  const [shownPage, setShownPage] = useState(page);

  if (page !== shownPage) {
    setShownPage(page);
    setNavigation(null);
  }

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
      // Next cancels the browser's own navigation only for links it opens itself.
      if (!link || !event.defaultPrevented) return;
      const to = new URL(link.href);
      setNavigation(isCurrentAddress(to) ? null : { from: window.location.href, to });
    };
    // Going back between searches typed on one page keeps the same page object.
    const onPopState = () => setNavigation(null);
    window.addEventListener('click', onClick);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('click', onClick);
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  useEffect(() => {
    // Next reuses the page it has when only a typed search separates the two addresses, so `page` stays the same.
    // An earlier address change can still be rendering after the click, so the new query alone does not mean arrival.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Only the browser address tells that the page opened.
    setNavigation(current => (current?.from === window.location.href ? current : null));
  }, [searchParams]);

  return navigation?.to ?? null;
}
