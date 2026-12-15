import { unstable_cache } from 'next/cache';

export const COUNTS_CACHE_WINDOW_SECONDS = 600;
const STALE_WHILE_REVALIDATE_SECONDS = 60;
const FAILURE_BACKOFF_SECONDS = 30;

/**
 * A GET handler that serves public counts from a cache shared by every visitor and refreshed once per fixed window.
 * The window number is part of the cache key and the CDN lifetime ends with the window, so a response never carries
 * counts older than one window, plus the CDN's short revalidation grace. A failed read is not cached and answers 503
 * so the browser keeps every filter and tab; for a short while after it, this instance answers 503 without asking
 * the API again, so a slow API is not hit once more by every new visit.
 */
export function windowCachedRoute<TBody>(cacheKey: string, load: () => Promise<TBody>) {
  const windowMs = COUNTS_CACHE_WINDOW_SECONDS * 1000;
  const loadForWindow = unstable_cache((_window: number) => load(), [cacheKey], {
    revalidate: COUNTS_CACHE_WINDOW_SECONDS,
  });

  let retryAfter = 0;

  return async function GET(): Promise<Response> {
    const now = Date.now();
    if (now < retryAfter) return unavailable();
    const window = Math.floor(now / windowMs);
    const body = await loadForWindow(window).catch((error: unknown) => {
      console.error(`Failed to load ${cacheKey}`, error);
      return null;
    });
    if (body === null) {
      retryAfter = Date.now() + FAILURE_BACKOFF_SECONDS * 1000;
      return unavailable();
    }
    const secondsLeft = Math.max(1, Math.ceil(((window + 1) * windowMs - now) / 1000));
    return Response.json(body, {
      headers: {
        'Cache-Control': `public, s-maxage=${secondsLeft}, stale-while-revalidate=${STALE_WHILE_REVALIDATE_SECONDS}`,
      },
    });
  };
}

function unavailable() {
  return Response.json({ error: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
}
