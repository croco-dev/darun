import { unstable_cache } from 'next/cache';

export const COUNTS_CACHE_WINDOW_SECONDS = 600;
const STALE_WHILE_REVALIDATE_SECONDS = 60;

/**
 * A GET handler that serves public counts from a cache shared by every visitor and refreshed once per fixed window.
 * The window number is part of the cache key and the CDN lifetime ends with the window, so a response never carries
 * counts older than one window, plus the CDN's short revalidation grace. A failed read is not cached and answers 503
 * so the browser keeps every filter and tab.
 */
export function windowCachedRoute<TBody>(cacheKey: string, load: () => Promise<TBody>) {
  const windowMs = COUNTS_CACHE_WINDOW_SECONDS * 1000;
  const loadForWindow = unstable_cache((_window: number) => load(), [cacheKey], {
    revalidate: COUNTS_CACHE_WINDOW_SECONDS,
  });

  return async function GET(): Promise<Response> {
    const now = Date.now();
    const window = Math.floor(now / windowMs);
    const body = await loadForWindow(window).catch((error: unknown) => {
      console.error(`Failed to load ${cacheKey}`, error);
      return null;
    });
    if (body === null) {
      return Response.json({ error: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    const secondsLeft = Math.max(1, Math.ceil(((window + 1) * windowMs - now) / 1000));
    return Response.json(body, {
      headers: {
        'Cache-Control': `public, s-maxage=${secondsLeft}, stale-while-revalidate=${STALE_WHILE_REVALIDATE_SECONDS}`,
      },
    });
  };
}
