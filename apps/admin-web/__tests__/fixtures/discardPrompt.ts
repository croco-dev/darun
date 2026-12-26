import { fireEvent, screen, within } from '@testing-library/react';

export const closeMethods = ['닫기 버튼', 'Escape', '창 바깥', '취소 버튼'] as const;
export type CloseMethod = (typeof closeMethods)[number];

export function closeWindow(title: string, method: CloseMethod) {
  const dialog = screen.getByRole('dialog', { name: title });
  if (method === 'Escape') fireEvent.keyDown(document, { key: 'Escape' });
  else if (method === '창 바깥') {
    fireEvent.mouseDown(dialog);
    fireEvent.click(dialog);
  } else {
    fireEvent.click(within(dialog).getByRole('button', { name: method === '닫기 버튼' ? '닫기' : '취소' }));
  }
}

export function answerDiscard(answer: '계속 수정' | '변경 내용 버리기', title = '저장하지 않고 닫을까요?') {
  fireEvent.click(within(screen.getByRole('dialog', { name: title })).getByRole('button', { name: answer }));
}

export function blocksLeaving() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}
