// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductUserAction } from './ProductUserAction';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mockAddToast = vi.fn();

vi.mock('@darun/ui', async importOriginal => {
  const original = await importOriginal<typeof import('@darun/ui')>();
  return {
    ...original,
    useToast: () => ({
      addToast: mockAddToast,
      toasts: [],
      removeToast: vi.fn(),
    }),
  };
});

vi.mock('@darun/analytics-client', () => ({ track: vi.fn(), AnalyticsEvents: {} }));

const productLinks = vi.hoisted(() => ({
  current: {
    links: [
      {
        id: 'docs',
        role: 'documentation',
        isPrimary: true,
        title: '',
        link: 'https://docs.example',
        displayLink: '',
        iconUrl: null,
      },
      {
        id: 'site',
        role: 'official',
        isPrimary: false,
        title: '',
        link: 'https://site.example',
        displayLink: '',
        iconUrl: null,
      },
      {
        id: 'app',
        role: 'download',
        isPrimary: false,
        title: '',
        link: 'https://app.example',
        displayLink: '',
        iconUrl: null,
      },
    ],
    error: undefined as Error | undefined,
    refetch: () => Promise.resolve(),
  },
  query: { queryRef: {}, refetch: () => Promise.resolve() },
  /** While set, reading the links suspends, as a fresh client query does during hydration. */
  pending: null as Promise<void> | null,
}));
vi.mock('../ProductLinks/useProductLinks', async () => {
  const { use } = await import('react');
  return {
    useProductLinksQuery: () => productLinks.query,
    useProductLinks: () => {
      if (productLinks.pending) use(productLinks.pending);
      return productLinks.current;
    },
  };
});

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: { label?: string }) => {
    if (key === 'opensInNewTab') return `${values?.label} (새 창)`;
    if (key === 'voteSuccess') return '투표가 완료되었습니다!';
    if (key === 'upvoted') return '추천 완료';
    if (key === 'upvote') return '추천하기';
    return key;
  },
  useLocale: () => 'ko',
}));

const viewProps = {
  voteCountUnavailable: false,
  voteCountLoading: false,
  retryVoteCount: vi.fn(),
  voteCount: 10,
  upvoteProduct: vi.fn(),
  voted: false,
  loading: false,
  error: null,
  slug: 'test-product',
  success: false,
};

describe('ProductUserAction Toast Integration', () => {
  let root: Root | undefined;
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    mockAddToast.mockClear();
  });

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = undefined;
    }
    document.body.replaceChildren();
    window.history.replaceState(null, '', '/');
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('calls addToast with error when error state is present', () => {
    act(() => {
      root?.render(
        <ProductUserAction.ViewComponent
          voteCountUnavailable={false}
          voteCountLoading={false}
          retryVoteCount={vi.fn()}
          voteCount={10}
          upvoteProduct={vi.fn()}
          voted={false}
          loading={false}
          error="투표에 실패했습니다. 다시 시도해주세요."
          slug="test-product"
          success={false}
        />
      );
    });

    expect(mockAddToast).toHaveBeenCalledWith('투표에 실패했습니다. 다시 시도해주세요.', 'error');
  });

  it('calls addToast only for a successful current mutation', () => {
    act(() => {
      root?.render(
        <ProductUserAction.ViewComponent
          voteCountUnavailable={false}
          voteCountLoading={false}
          retryVoteCount={vi.fn()}
          voteCount={11}
          upvoteProduct={vi.fn()}
          voted={true}
          loading={false}
          error={null}
          slug="test-product"
          success={true}
        />
      );
    });

    expect(mockAddToast).toHaveBeenCalledWith('투표가 완료되었습니다!', 'success');
  });

  it('does not toast a restored vote and keeps the completed action opaque and inert', () => {
    act(() => {
      root?.render(
        <ProductUserAction.ViewComponent
          voteCountUnavailable={false}
          voteCountLoading={false}
          retryVoteCount={vi.fn()}
          voteCount={11}
          upvoteProduct={vi.fn()}
          voted={true}
          loading={false}
          error={null}
          success={false}
          slug="restored"
        />
      );
    });
    expect(mockAddToast).not.toHaveBeenCalled();
    const button = container.querySelector('[data-testid="upvote-btn"]') as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('추천 완료');
  });

  it.each(['denied', 'unsupported'] as const)(
    'shows copy failure (%s) and can retry the current link from the more menu',
    async failure => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      window.history.replaceState(null, '', '/en/products/test-product?source=search#features');
      if (failure === 'denied') writeText.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
      const clipboard = { writeText };
      vi.stubGlobal('navigator', {
        clipboard: failure === 'denied' ? clipboard : undefined,
      });

      act(() => root?.render(<ProductUserAction.ViewComponent {...viewProps} />));

      const copy = () => {
        const button = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
          item => item.textContent === 'copyLink'
        )!;
        return act(async () => button.click());
      };
      await copy();

      expect(container.querySelector('output')?.textContent).toBe('copyFailed');
      expect(mockAddToast).not.toHaveBeenCalled();

      if (failure === 'unsupported') {
        const status = container.querySelector('output')!;
        const previousMessage = status.firstChild;
        await copy();
        expect(status.textContent).toBe('copyFailed');
        expect(status.firstChild).not.toBe(previousMessage);
      }

      vi.stubGlobal('navigator', { clipboard });
      await copy();

      expect(writeText).toHaveBeenLastCalledWith(window.location.href);
      expect(container.querySelector('output')?.textContent).toBe('');
      // One confirmation: the toast. The menu closes instead of swapping an icon.
      expect(mockAddToast).toHaveBeenCalledExactlyOnceWith('copySuccess', 'success');
    }
  );

  it('복사한 링크에는 지금 방문의 유입 출처가 남지 않는다', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    window.history.replaceState(null, '', '/ko/products/test-product?from=ranking&view=all#features');
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    act(() => root?.render(<ProductUserAction.ViewComponent {...viewProps} />));
    const copy = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      item => item.textContent === 'copyLink'
    )!;

    await act(async () => copy.click());

    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      `${window.location.origin}/ko/products/test-product?view=all#features`
    );
    expect(window.location.search).toBe('?from=ranking&view=all');
  });
});

describe('product hero actions', () => {
  let root: Root | undefined;
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    localStorage.clear();
  });

  afterEach(() => {
    act(() => root?.unmount());
    document.body.replaceChildren();
    localStorage.clear();
  });

  const primaryControls = () =>
    [...container.querySelectorAll<HTMLElement>('a, button')].filter(element =>
      /(^|\s)bg-(dark-900|primary)(\s|$)/.test(element.className)
    );

  it('keeps the official site as the only primary action, even after voting and adding to compare', () => {
    localStorage.setItem('compare-products', JSON.stringify(['test-product']));
    act(() => root?.render(<ProductUserAction.ViewComponent {...viewProps} voted />));

    expect(primaryControls().map(element => element.getAttribute('href'))).toEqual(['https://site.example']);
    expect(container.querySelector('[data-testid="compare-button"]')?.textContent).toContain('added');
    expect(container.querySelector('[data-testid="upvote-btn"]')?.getAttribute('aria-pressed')).toBe('true');
    // A primary documentation link is not promoted; it waits in the menu with the other links.
    const menuLinks = [...container.querySelectorAll<HTMLAnchorElement>('[hidden] a')].map(link => link.href);
    expect(menuLinks).toEqual(['https://docs.example/', 'https://app.example/']);
  });

  it('shows no primary button when the service has no official site', () => {
    productLinks.current = {
      ...productLinks.current,
      links: productLinks.current.links.filter(link => link.role !== 'official'),
    };
    try {
      act(() => root?.render(<ProductUserAction.ViewComponent {...viewProps} />));
      expect(primaryControls()).toHaveLength(0);
    } finally {
      productLinks.current = { ...productLinks.current, links: [...productLinks.current.links] };
    }
  });

  it('opens the more menu from the keyboard, closes it with Escape and returns focus', () => {
    act(() => root?.render(<ProductUserAction.ViewComponent {...viewProps} />));
    const trigger = container.querySelector<HTMLButtonElement>('button[aria-label="more"]')!;
    const panel = document.getElementById(trigger.getAttribute('aria-controls')!)!;
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hidden).toBe(true);

    trigger.focus();
    act(() => trigger.click());

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hidden).toBe(false);
    expect(document.activeElement?.textContent).toBe('copyLink');

    act(() => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hidden).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  it('opens the server-rendered more menu with the copy item while the links are still loading', async () => {
    const page = document.createElement('div');
    document.body.appendChild(page);
    page.innerHTML = renderToString(<ProductUserAction.ViewComponent {...viewProps} />);
    const serverTrigger = page.querySelector<HTMLButtonElement>('button[aria-label="more"]')!;
    const linksLoaded = Promise.withResolvers<void>();
    productLinks.pending = linksLoaded.promise;
    let hydrated: Root | undefined;
    try {
      await act(async () => {
        hydrated = hydrateRoot(page, <ProductUserAction.ViewComponent {...viewProps} />);
      });
      await act(async () => hydrated?.render(<ProductUserAction.ViewComponent {...viewProps} voteCount={11} />));

      expect(page.querySelector('button[aria-label="more"]')).toBe(serverTrigger);
      serverTrigger.focus();
      act(() => serverTrigger.click());
      expect(serverTrigger.getAttribute('aria-expanded')).toBe('true');
      expect(document.activeElement?.textContent).toBe('copyLink');

      productLinks.pending = null;
      await act(async () => linksLoaded.resolve());

      expect(page.querySelector('button[aria-label="more"]')).toBe(serverTrigger);
      expect(serverTrigger.getAttribute('aria-expanded')).toBe('true');
      expect(page.querySelector('a[href="https://docs.example"]')).not.toBeNull();
    } finally {
      productLinks.pending = null;
      act(() => hydrated?.unmount());
      page.remove();
    }
  });

  it('closes the more menu when focus moves out of it', () => {
    act(() =>
      root?.render(
        <>
          <ProductUserAction.ViewComponent {...viewProps} />
          <button type="button">outside</button>
        </>
      )
    );
    const trigger = container.querySelector<HTMLButtonElement>('button[aria-label="more"]')!;
    act(() => trigger.click());
    const outside = [...container.querySelectorAll('button')].find(button => button.textContent === 'outside')!;
    act(() => outside.focus());
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('ToastProvider Accessibility', () => {
  let root: Root | undefined;
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = undefined;
    }
    document.body.replaceChildren();
  });

  it('renders success toast with role="status" and aria-live="polite"', async () => {
    const { ToastProvider: RealTP, useToast: realUseToast } =
      await vi.importActual<typeof import('@darun/ui')>('@darun/ui');

    function Trigger() {
      const { addToast } = realUseToast();
      React.useEffect(() => {
        addToast('성공했습니다!', 'success');
      }, [addToast]);
      return null;
    }

    act(() => {
      root?.render(
        <RealTP>
          <Trigger />
        </RealTP>
      );
    });

    const toast = container.querySelector('[data-testid="toast-success"]');
    expect(toast).not.toBeNull();
    expect(toast?.getAttribute('role')).toBe('status');
    expect(toast?.getAttribute('aria-live')).toBe('polite');
    expect(toast?.textContent).toBe('성공했습니다!');
  });

  it('renders error toast with role="alert" and aria-live="assertive"', async () => {
    const { ToastProvider: RealTP, useToast: realUseToast } =
      await vi.importActual<typeof import('@darun/ui')>('@darun/ui');

    function Trigger() {
      const { addToast } = realUseToast();
      React.useEffect(() => {
        addToast('오류가 발생했습니다', 'error');
      }, [addToast]);
      return null;
    }

    act(() => {
      root?.render(
        <RealTP>
          <Trigger />
        </RealTP>
      );
    });

    const toast = container.querySelector('[data-testid="toast-error"]');
    expect(toast).not.toBeNull();
    expect(toast?.getAttribute('role')).toBe('alert');
    expect(toast?.getAttribute('aria-live')).toBe('assertive');
    expect(toast?.textContent).toBe('오류가 발생했습니다');
  });
});
