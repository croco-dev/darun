// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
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

vi.mock('../CompareButton', () => ({
  CompareButton: () => <div data-testid="mock-compare-button">Compare</div>,
}));

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => {
    if (key === 'voteSuccess') return '투표가 완료되었습니다!';
    if (key === 'upvoted') return '추천 완료';
    if (key === 'upvote') return '추천하기';
    return key;
  },
  useLocale: () => 'ko',
}));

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
    'shows copy failure (%s) and can retry the current link',
    async failure => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      window.history.replaceState(null, '', '/en/products/test-product?source=search#features');
      if (failure === 'denied') writeText.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
      const clipboard = { writeText };
      vi.stubGlobal('navigator', {
        clipboard: failure === 'denied' ? clipboard : undefined,
      });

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
            error={null}
            slug="test-product"
            success={false}
          />
        );
      });

      const button = container.querySelector<HTMLButtonElement>('[data-testid="share-btn"]')!;
      await act(async () => button.click());

      expect(container.querySelector('output')?.textContent).toBe('copyFailed');
      expect(button.getAttribute('aria-label')).toBe('copyLink');
      expect(mockAddToast).not.toHaveBeenCalled();

      if (failure === 'unsupported') {
        const status = container.querySelector('output')!;
        const previousMessage = status.firstChild;
        await act(async () => button.click());
        expect(status.textContent).toBe('copyFailed');
        expect(status.firstChild).not.toBe(previousMessage);
      }

      vi.stubGlobal('navigator', { clipboard });
      await act(async () => button.click());

      expect(writeText).toHaveBeenLastCalledWith(window.location.href);
      expect(container.querySelector('output')?.textContent).toBe('');
      expect(button.getAttribute('aria-label')).toBe('copied');
      expect(mockAddToast).toHaveBeenCalledExactlyOnceWith('copySuccess', 'success');
    }
  );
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
