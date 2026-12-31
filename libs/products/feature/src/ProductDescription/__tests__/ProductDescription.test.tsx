// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductDescription, SavedProductDescription } from '../ProductDescription';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | undefined;
const noVerification = { verificationError: undefined, verificationPending: false };

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
    root = undefined;
  }
  document.body.replaceChildren();
});

describe('ProductDescription', () => {
  it('shows skeleton until sanitizer loads, then renders sanitized HTML', async () => {
    const description = `<p><strong>상세</strong></p><script>alert('xss')</script>`;
    const container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <ProductDescription.ViewComponent
          {...noVerification}
          description={description}
          loading={false}
          error={undefined}
          refetch={async () => ({}) as never}
        />
      );
    });

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('.animate-pulse')).not.toBeNull();

    for (let index = 0; index < 40 && !container.querySelector('strong'); index += 1) {
      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 20));
      });
    }

    expect(container.querySelector('strong')?.textContent).toBe('상세');
    expect(container.querySelector('script')).toBeNull();
    expect(container.textContent).not.toContain('<strong>');
  });

  it.each([
    [
      '줄바꿈으로만 나눈 소개는 공개 화면처럼 문단과 줄로 나누고 위험한 태그를 뺀다',
      '토스는 금융 앱입니다.\n\n[자산]\n+ <b onclick="alert(1)">계좌</b> 조회',
      '<p>토스는 금융 앱입니다.</p><p>[자산]<br>+ <b>계좌</b> 조회</p>',
    ],
    [
      'HTML로 저장한 소개는 그대로 보여 준다',
      '<p>토스는\n금융 앱입니다.</p>\n<ul><li>계좌 조회</li></ul>',
      '<p>토스는\n금융 앱입니다.</p>\n<ul><li>계좌 조회</li></ul>',
    ],
  ])('%s', async (_name, description, html) => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root?.render(<SavedProductDescription description={description} />));
    await vi.waitFor(() => expect(container.querySelector('.animate-pulse')).toBeNull());
    expect(container.firstElementChild?.innerHTML).toBe(html);
  });

  it('renders empty message when description is empty or only whitespace', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <ProductDescription.ViewComponent
          {...noVerification}
          description="   "
          loading={false}
          error={undefined}
          refetch={async () => ({}) as never}
        />
      );
    });

    expect(container.textContent).toBe('설명이 없습니다.');
  });

  it('renders loading state when loading is true', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <ProductDescription.ViewComponent
          {...noVerification}
          description={null}
          loading={true}
          error={undefined}
          refetch={async () => ({}) as never}
        />
      );
    });

    expect(container.textContent).toContain('불러오는 중...');
  });

  it('renders error state when error is provided', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <ProductDescription.ViewComponent
          {...noVerification}
          description={null}
          loading={false}
          error={new Error('인증 오류')}
          refetch={async () => ({}) as never}
        />
      );
    });

    expect(container.textContent).toContain('설명을 불러오지 못했습니다.');
    expect(container.textContent).toContain('다시 시도');
  });
});
