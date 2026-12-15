// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { AppStoreAddPanel } from './AppStoreAddPanel';

vi.mock('./AppStoreScrapeForm', () => ({ AppStoreScrapeForm: () => <form aria-label="App Store 검색" /> }));

it('opens the App Store search from the header and keeps it mounted while closed', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => root.render(<AppStoreAddPanel />));
    const toggle = container.querySelector('button')!;
    const panel =
      document.getElementById(toggle.getAttribute('aria-controls')!) ?? container.querySelector('[hidden]')!;
    expect(container.querySelector('h1')?.textContent).toBe('앱 관리');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hidden).toBe(true);
    expect(panel.querySelector('form')).not.toBeNull();

    await act(async () => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hidden).toBe(false);
    expect(toggle.textContent).toBe('앱 추가 닫기');
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
