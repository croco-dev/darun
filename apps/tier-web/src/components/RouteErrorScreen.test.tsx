// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { RouteErrorScreen } from './RouteErrorScreen';

it('asks Next to re-fetch the failed route instead of only clearing the error state', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const retry = vi.fn();
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<RouteErrorScreen title="앱 목록을 불러오지 못했습니다" retry={retry} />));
    expect(container.querySelector('[role="alert"] h1')?.textContent).toBe('앱 목록을 불러오지 못했습니다');
    await act(async () => container.querySelector('button')!.click());
    expect(retry).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
