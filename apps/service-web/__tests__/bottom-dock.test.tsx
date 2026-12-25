// @vitest-environment jsdom
import { ToastProvider, useBottomDockLayer, useToast } from '@darun/ui';
import { act, cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { useEffect } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { Layout } from '../../../libs/shared/ui-layout/src/Layout';
import ko from '../messages/ko.json';

// The header and footer are not part of the bottom stack.
vi.mock('../../../libs/shared/ui-layout/src/libs/Header', () => ({ Header: () => null }));
vi.mock('../../../libs/shared/ui-layout/src/libs/Footer', () => ({ Footer: () => null }));

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('style');
});

function Tray() {
  return <div ref={useBottomDockLayer<HTMLDivElement>('tray')} data-testid="tray" />;
}

function Notify() {
  const { addToast } = useToast();
  useEffect(() => addToast('링크가 복사되었습니다.', 'success'), [addToast]);
  return null;
}

it('stacks the toasts above the compare tray and the scroll-to-top button above both', () => {
  const heights = new Map([
    ['tray', 64],
    ['toast-stack', 48],
  ]);
  const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement
  ) {
    return { height: heights.get(this.dataset.testid ?? '') ?? 0 } as DOMRect;
  });
  try {
    render(
      <NextIntlClientProvider locale="ko" messages={ko}>
        <ToastProvider>
          <Layout>
            <Tray />
            <Notify />
          </Layout>
        </ToastProvider>
      </NextIntlClientProvider>
    );

    const root = document.documentElement.style;
    expect(root.getPropertyValue('--bottom-dock-tray')).toBe('76px');
    expect(screen.getByTestId('toast-stack').className).toContain(
      'bottom-[calc(max(1rem,env(safe-area-inset-bottom,1rem))_+_var(--bottom-dock-tray,0px))]'
    );
    const scrollToTop = document.querySelector(`button[aria-label="${ko.Layout.scrollToTop}"]`)!;
    expect(scrollToTop.className).toContain('var(--bottom-dock-tray,0px)_+_var(--bottom-dock-toasts,0px)');
    // The page keeps room under the footer for the tray, so nothing at the end of the page sits behind it.
    expect(document.querySelector('.min-h-dvh')?.className).toContain('pb-[var(--bottom-dock-tray,0px)]');
  } finally {
    rect.mockRestore();
  }
});

it.each([
  [false, 'smooth'],
  [true, 'instant'],
])('moves focus to the top of the content when going back up (reduced motion: %s)', (matches, behavior) => {
  const scrollTo = vi.fn();
  vi.stubGlobal('scrollTo', scrollTo);
  vi.stubGlobal('matchMedia', () => ({ matches }));
  try {
    render(
      <NextIntlClientProvider locale="ko" messages={ko}>
        <Layout>
          <a href="/first">첫 링크</a>
        </Layout>
      </NextIntlClientProvider>
    );
    const button = document.querySelector<HTMLButtonElement>(`button[aria-label="${ko.Layout.scrollToTop}"]`)!;
    button.focus();
    button.click();

    expect(document.activeElement?.id).toBe('main-content');
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior });
  } finally {
    vi.unstubAllGlobals();
  }
});

it('publishes the toast stack height while a toast is shown and clears it afterwards', () => {
  const observers: { notify: () => void }[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly callback: () => void) {
        observers.push({ notify: () => this.callback() });
      }
      observe() {}
      disconnect() {}
    }
  );
  const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement
  ) {
    return { height: this.dataset.testid === 'toast-stack' ? this.childElementCount * 48 : 0 } as DOMRect;
  });
  try {
    const view = render(
      <ToastProvider>
        <Notify />
      </ToastProvider>
    );
    act(() => observers.forEach(observer => observer.notify()));
    expect(document.documentElement.style.getPropertyValue('--bottom-dock-toasts')).toBe('60px');

    view.unmount();
    expect(document.documentElement.style.getPropertyValue('--bottom-dock-toasts')).toBe('');
  } finally {
    rect.mockRestore();
    vi.unstubAllGlobals();
  }
});
