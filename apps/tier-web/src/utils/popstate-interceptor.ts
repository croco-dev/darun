type PopStateInterceptor = (event: PopStateEvent) => void;

let interceptor: PopStateInterceptor | null = null;

export function setPopStateInterceptor(next: PopStateInterceptor | null) {
  interceptor = next;
}

/**
 * Lets a page stop a back or forward move before the router reacts. Window listeners run in registration order in
 * Chromium even with `capture`, so this has to be called before the router adds its own listener.
 */
export function listenBeforeRouter() {
  window.addEventListener('popstate', event => interceptor?.(event), true);
}
