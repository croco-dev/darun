// @vitest-environment jsdom
import { act, type ComponentPropsWithoutRef, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, test, vi } from 'vitest';
import { TierAnalytics } from './TierAnalytics';

vi.mock('next/script', () => ({
  default: function ScriptFixture({
    onReady,
    ...props
  }: Omit<ComponentPropsWithoutRef<'script'>, 'onReady'> & { onReady: () => void }) {
    useEffect(() => {
      onReady();
    }, [onReady]);
    return <script {...props} type="application/json" />;
  },
}));

test.each([false, true])('sanitizes pageviews and skips replacements (prerender: %s)', async prerendering => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const pageViews: string[] = [];
  vi.stubGlobal('AhrefsAnalytics', {
    sendEvent(event: string) {
      expect(event).toBe('pageview');
      pageViews.push(document.querySelector<HTMLScriptElement>('script[data-page-location]')!.dataset.pageLocation!);
    },
  });
  let isPrerendering = prerendering;
  Object.defineProperty(document, 'prerendering', { configurable: true, get: () => isPrerendering });
  const origin = window.location.origin;
  window.history.replaceState(null, '', '/apps?q=shared+search&source=fixture');
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);

  try {
    await act(async () => root.render(<TierAnalytics />));
    if (prerendering) {
      expect(pageViews).toEqual([]);
      isPrerendering = false;
      document.dispatchEvent(new Event('prerenderingchange'));
    }
    expect(pageViews).toEqual([origin + '/apps?source=fixture']);

    window.history.pushState(null, '', '/apps?q=another+search&source=fixture');
    window.history.replaceState(null, '', '/admin?query=editing');
    expect(pageViews).toEqual([origin + '/apps?source=fixture']);

    window.history.pushState(null, '', '/new?source=fixture');
    expect(pageViews).toEqual([origin + '/apps?source=fixture', origin + '/new?source=fixture']);

    window.history.replaceState(null, '', '/apps?q=restored+search&source=fixture');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(pageViews).toEqual([
      origin + '/apps?source=fixture',
      origin + '/new?source=fixture',
      origin + '/apps?source=fixture',
    ]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    Reflect.deleteProperty(document, 'prerendering');
    vi.unstubAllGlobals();
  }
});
