import { readListPosition, readListReturn } from '@/utils/list-return';
// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppCard, formatAddedDate } from './AppCard';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.sessionStorage.clear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('app card', () => {
  it('lets screen readers read the name, tier and description instead of a replacement label', async () => {
    await act(async () =>
      root.render(<AppCard id="app-1" name="Example" description="Liquid Glass 지원" iconUrl={null} tier={null} />)
    );
    const link = container.querySelector('a')!;
    expect(link.getAttribute('aria-label')).toBeNull();
    expect(link.textContent).toContain('Example');
    expect(link.textContent).toContain('검토 전');
    expect(link.textContent).toContain('Liquid Glass 지원');
  });

  it('remembers the list it was opened from so the detail page can return to it', async () => {
    window.history.replaceState(null, '', '/apps?tier=pending&q=foo');
    await act(async () =>
      root.render(<AppCard id="app-1" name="Example" description={null} iconUrl={null} tier={2} />)
    );
    const link = container.querySelector('a')!;
    link.addEventListener('click', event => event.preventDefault());
    await act(async () => link.click());
    expect(readListReturn('app-1')).toBe('/apps?tier=pending&q=foo');
    expect(readListReturn('other-app')).toBe('/apps');
  });

  it.each([{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }])(
    '%j로 눌러 다른 탭이나 창에 열면 보던 목록에 돌아올 자리를 남기지 않는다',
    async modifier => {
      window.history.replaceState(null, '', '/apps');
      await act(async () =>
        root.render(<AppCard id="app-1" name="Example" description={null} iconUrl={null} tier={2} loadedCount={24} />)
      );
      const link = container.querySelector('a')!;
      link.addEventListener('click', event => event.preventDefault());
      await act(async () =>
        link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...modifier }))
      );
      expect(readListPosition()).toBeNull();
      await act(async () => link.click());
      expect(readListPosition()?.appId).toBe('app-1');
    }
  );

  it('shows when the app was added in Korean time', async () => {
    await act(async () =>
      root.render(
        <AppCard
          id="app-1"
          name="Example"
          description={null}
          iconUrl={null}
          tier={null}
          addedAt="2026-12-12T15:30:00"
        />
      )
    );
    expect(container.querySelector('time')?.textContent).toBe('2026년 12월 13일');
  });
});

it.each([
  ['2026-12-12T14:59:59', '2026년 12월 12일'],
  ['2026-12-12T15:00:00', '2026년 12월 13일'],
  ['2026-12-12T15:00:00+00:00', '2026년 12월 13일'],
  ['2026-12-12T23:00:00+09:00', '2026년 12월 12일'],
  ['2026-12-12T15:00:00.123456', '2026년 12월 13일'],
  ['2026-12-12T14:59:59.999999+00:00', '2026년 12월 12일'],
  ['not a date', null],
])('formats %s as %s', (value, expected) => {
  expect(formatAddedDate(value)).toBe(expected);
});
