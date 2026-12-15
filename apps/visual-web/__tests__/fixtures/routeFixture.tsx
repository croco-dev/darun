import type * as RouterContextModule from 'next/dist/shared/lib/app-router-context.shared-runtime';
import type * as SearchContextModule from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { useMemo, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { createRequire } from 'node:module';

// Supply the actual Next contexts instead of mocking the explorer, its hooks,
// the router adapter or Apollo. popstate rerenders the route boundary.
// pnpm installs distinct Next peer instances for the app and utils-router.
// Resolve the context from the adapter's instance, which is selected at runtime.
const require = createRequire(import.meta.url);
const routerRequire = createRequire(require.resolve('@darun/utils-router'));
const { AppRouterContext } = routerRequire(
  'next/dist/shared/lib/app-router-context.shared-runtime'
) as typeof RouterContextModule;
const { SearchParamsContext } = routerRequire(
  'next/dist/shared/lib/hooks-client-context.shared-runtime'
) as typeof SearchContextModule;
export const subscribe = (listener: () => void) => {
  window.addEventListener('popstate', listener);
  return () => window.removeEventListener('popstate', listener);
};
const getSnapshot = () => window.location.search;
export const navigate = (url: string) => {
  window.history.pushState(null, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
};
const router = {
  bfcacheId: 'synthetic-route-fixture',
  push: navigate,
  replace: navigate,
  prefetch: () => {},
  back: () => window.history.back(),
  forward: () => window.history.forward(),
  refresh: () => {},
};

export function RouteFixture({ children }: { children: ReactNode }) {
  const search = useSyncExternalStore(subscribe, getSnapshot);
  const params = useMemo(() => new URLSearchParams(search), [search]);
  return (
    <AppRouterContext.Provider value={router}>
      <SearchParamsContext.Provider value={params}>{children}</SearchParamsContext.Provider>
    </AppRouterContext.Provider>
  );
}
