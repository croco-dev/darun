import { useEffect, useState } from 'react';

/**
 * The page a clicked link is opening, or `null` once it has opened. The address stays on the previous page until then,
 * and writing to it cancels the navigation. `page` is an object from the server, new each time a page opens, so a
 * navigation also ends when another one to the same address takes its place.
 */
export function useLinkDestination(page: object) {
  const [destination, setDestination] = useState<URL | null>(null);
  const [shownPage, setShownPage] = useState(page);

  if (page !== shownPage) {
    setShownPage(page);
    setDestination(null);
  }

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
      // Next cancels the browser's own navigation only for links it opens itself.
      if (link && event.defaultPrevented) setDestination(new URL(link.href));
    };
    // Going back between searches typed on one page keeps the same page object.
    const onPopState = () => setDestination(null);
    window.addEventListener('click', onClick);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('click', onClick);
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  return destination;
}
