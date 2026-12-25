// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AdSenseScript } from '../app/AdSenseScript';

// React adds a script once per document, so every test needs a document of its own.
let page: Document;
const adScripts = () => page.querySelectorAll('script[src*="adsbygoogle.js"]');
const renderScript = () => render(<AdSenseScript />, { container: page.body.appendChild(page.createElement('div')) });
const wait = (milliseconds: number) => {
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });
};

beforeEach(() => {
  page = document.implementation.createHTMLDocument();
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('leaves the ad script out of the server-rendered page', () => {
  expect(renderToString(<AdSenseScript />)).toBe('');
});

it('requests ads three seconds after the page has loaded', () => {
  vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive');
  renderScript();
  wait(10_000);
  expect(adScripts()).toHaveLength(0);

  window.dispatchEvent(new Event('load'));
  wait(2_999);
  expect(adScripts()).toHaveLength(0);
  wait(1);
  expect(adScripts()).toHaveLength(1);
});

it('requests ads once when the page had already loaded before it was hydrated', () => {
  vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
  const { unmount } = renderScript();
  wait(2_999);
  expect(adScripts()).toHaveLength(0);
  wait(1);
  expect(adScripts()).toHaveLength(1);

  unmount();
  renderScript();
  wait(3_000);
  expect(adScripts()).toHaveLength(1);
});

it('does not request ads after it is removed while waiting', () => {
  vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
  const { unmount } = renderScript();
  wait(1_000);
  unmount();
  wait(10_000);
  expect(adScripts()).toHaveLength(0);
});
