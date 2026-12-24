// @vitest-environment jsdom

import { ToastProvider } from '@darun/ui';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FlowDetail } from '../features/flows/FlowDetail';
import type { FlowDetailData } from '../features/flows/useFlowDetail';

vi.mock('@darun/utils-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/utils-router')>()),
  useSearchParams: () => new URLSearchParams(renderedSearch),
}));
vi.mock('../features/collections/SaveButton', () => ({ SaveButton: () => null }));
vi.mock('../features/saves/VisualSaveButton', () => ({ VisualSaveButton: () => null }));

let renderedSearch = '';

const detail: FlowDetailData = {
  id: 'checkout',
  title: '결제하기',
  description: '',
  platform: 'IOS',
  flowType: 'CHECKOUT',
  stepCount: 3,
  steps: ['장바구니', '결제 수단', '완료'].map((title, position) => ({
    position,
    caption: '',
    screenshot: { id: `step-${position}`, imageUrl: `/step-${position}.png`, imageAlt: `${title} 화면`, title },
  })),
  product: { id: 'shop', name: '상점', slug: 'shop', summary: null, logoUrl: '' },
  relatedFlows: [],
  relatedFlowTotalCount: 0,
};

const view = (flow = detail) => (
  <ToastProvider>
    <FlowDetail.ViewComponent
      status="loaded"
      detail={flow}
      retry={() => {}}
      relatedStatus="loaded"
      retryRelated={() => {}}
    />
  </ToastProvider>
);

it('거절 화면과 기본 승인 화면을 같은 분기점에서 선택하고 기존 검색 조건을 유지한다', () => {
  const flow = {
    ...detail,
    steps: [
      { ...detail.steps[0], branchLabel: '승인 거절', branchTargetScreenshotId: 'step-2' },
      ...detail.steps.slice(1),
    ],
  };
  renderedSearch = '?from=search';
  const { rerender } = render(view(flow));
  fireEvent.click(screen.getByRole('button', { name: '승인 거절' }));
  expect(window.location.search).toBe('?from=search&step=3');
  renderedSearch = window.location.search;
  rerender(view(flow));
  fireEvent.click(screen.getByRole('button', { name: '분기점으로 돌아가기' }));
  expect(window.location.search).toBe('?from=search');
  renderedSearch = window.location.search;
  rerender(view(flow));
  fireEvent.click(screen.getByRole('button', { name: /기본 경로/ }));
  expect(window.location.search).toBe('?from=search&step=2');
  renderedSearch = window.location.search;
  rerender(view(flow));
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  expect(window.location.search).toBe('?from=search&step=2');
  expect(screen.getByRole('button', { name: '다음 단계' }).matches(':disabled')).toBe(true);
});

it('복구 주소를 새로 열어도 거쳐 온 분기점으로 차례대로 복귀한다', () => {
  const flow = {
    ...detail,
    stepCount: 5,
    steps: ['요청', '성공', '거절', '재시도', '다른 카드'].map((title, index) => ({
      position: index,
      caption: title,
      screenshot: { id: `s${index}`, title, imageAlt: title, imageUrl: `/${index}.png` },
      ...(index === 0 || index === 2 ? { branchLabel: '다른 경로', branchTargetScreenshotId: `s${index + 2}` } : {}),
    })),
  };
  renderedSearch = '?step=5';
  const { rerender } = render(view(flow));
  fireEvent.click(screen.getByRole('button', { name: '분기점으로 돌아가기' }));
  expect(window.location.search).toBe('?step=3');
  renderedSearch = window.location.search;
  rerender(view(flow));
  fireEvent.click(screen.getByRole('button', { name: '분기점으로 돌아가기' }));
  expect(window.location.search).toBe('');
});

it('스터디에서 바로 다음 화면과 해설을 직접 열고, 연결이 끊기면 일반 탐색으로 돌아간다', () => {
  renderedSearch = '?step=2&study=1';
  const start = {
    ...detail.steps[1],
    studyTargetScreenshotId: 'step-2',
    studyQuestion: '결제 후에는?',
    studyExplanation: '주문 번호를 표시합니다.',
  };
  const { rerender } = render(view({ ...detail, steps: [detail.steps[0], start, detail.steps[2]] }));
  expect(screen.getByRole('heading', { name: '결제 후에는?' })).toBeTruthy();
  expect(screen.getByAltText('결제 수단 화면')).toBeTruthy();
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  expect(screen.queryByAltText('완료 화면')).toBeNull();
  expect(screen.queryByText(start.studyExplanation)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '다음 화면과 해설 보기' }));
  expect(screen.getByAltText('완료 화면')).toBeTruthy();
  expect(screen.getByText(start.studyExplanation)).toBeTruthy();
  rerender(view({ ...detail, steps: [detail.steps[2], start, detail.steps[0]] }));
  expect(screen.queryByText(start.studyExplanation)).toBeNull();
  expect(screen.getByRole('button', { name: '다음 단계' })).toBeTruthy();
});

it('질문 없는 전환에서 일반 탐색을 계속하면 다음 질문을 자동으로 열지 않는다', () => {
  renderedSearch = '?step=1&study=1';
  const flow = {
    ...detail,
    steps: [
      detail.steps[0],
      {
        ...detail.steps[1],
        studyTargetScreenshotId: 'step-2',
        studyQuestion: '다음은?',
        studyExplanation: '주문 번호',
      },
      detail.steps[2],
    ],
  };
  const { rerender } = render(view(flow));
  fireEvent.click(screen.getByRole('button', { name: '다음 단계' }));
  renderedSearch = window.location.search;
  rerender(view(flow));
  expect(screen.getByRole('link', { name: '다음 화면 예상하기' })).toBeTruthy();
  expect(screen.queryByText('다음은?')).toBeNull();
});

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true;
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = false;
        this.dispatchEvent(new Event('close'));
      },
    },
  });
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
  renderedSearch = '';
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
});

it('moves between steps by swiping the step image and ignores mostly vertical drags', () => {
  render(view());
  const stepImage = screen.getByRole('img', { name: '장바구니 화면' });
  fireEvent.touchStart(stepImage, { touches: [{ clientX: 300, clientY: 200 }] });
  fireEvent.touchEnd(stepImage, { changedTouches: [{ clientX: 180, clientY: 210 }] });
  expect(window.location.search).toBe('?step=2');

  fireEvent.touchStart(stepImage, { touches: [{ clientX: 300, clientY: 200 }] });
  fireEvent.touchEnd(stepImage, { changedTouches: [{ clientX: 240, clientY: 420 }] });
  expect(window.location.search).toBe('?step=2');
});

it('keeps previous and next step controls next to the step counter', () => {
  renderedSearch = '?step=2';
  window.history.replaceState(null, '', '/flows/checkout?step=2');
  render(view());
  expect(screen.getByText('2 / 3')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '다음 단계' }));
  expect(window.location.search).toBe('?step=3');
  fireEvent.click(screen.getByRole('button', { name: '이전 단계' }));
  expect(window.location.search).toBe('');
});

it('shows the zoomed step at its real size on request', () => {
  render(view());
  const stepImage = screen.getByRole('region', { name: '플로우 단계 이미지' });
  fireEvent.load(within(stepImage).getByRole('img', { name: '장바구니 화면' }));
  fireEvent.click(within(stepImage).getByRole('button', { name: '확대' }));
  const dialog = screen.getByRole('dialog');
  const toggle = within(dialog).getByRole('button', { name: '원본 크기' });
  expect(within(dialog).getByRole('img').className).toContain('max-h-full');
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-pressed')).toBe('true');
  expect(within(dialog).getByRole('img').className).toContain('max-w-none');
  fireEvent.click(within(dialog).getByRole('button', { name: '닫기' }));
  expect(dialog.hasAttribute('open')).toBe(false);
});

it('단계 썸네일을 옆으로 밀거나 확대한 화면을 움직일 때는 단계를 바꾸지 않는다', () => {
  render(view());
  const swipeLeft = (target: Element) => {
    fireEvent.touchStart(target, { touches: [{ clientX: 300, clientY: 200 }] });
    fireEvent.touchEnd(target, { changedTouches: [{ clientX: 180, clientY: 210 }] });
  };
  swipeLeft(screen.getByRole('button', { name: '단계 2로 이동' }));
  expect(window.location.search).toBe('');

  vi.stubGlobal('visualViewport', { scale: 2 });
  swipeLeft(screen.getByRole('img', { name: '장바구니 화면' }));
  vi.unstubAllGlobals();
  expect(window.location.search).toBe('');
});
