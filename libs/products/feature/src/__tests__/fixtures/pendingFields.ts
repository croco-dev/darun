import { act, fireEvent, screen } from '@testing-library/react';

export const descriptionWithImageAndLink =
  '<img src="/screen.png"><p>먼저 <a href="https://example.com/old">안내</a>를 읽으세요.</p>';

export const pendingFields = [
  {
    target: 'link',
    open: '본문 링크 편집',
    label: '링크 주소',
    value: 'https://example.com/new',
    apply: '링크 적용',
    cancel: '링크 편집 취소',
  },
  {
    target: 'image',
    open: '이미지 캡션·출처 편집',
    label: '캡션',
    value: '첫 화면',
    apply: '캡션·출처 적용',
    cancel: '캡션·출처 편집 취소',
  },
  {
    target: 'image',
    open: '이미지 대체 텍스트 수정',
    label: '대체 텍스트',
    value: '첫 화면',
    apply: '대체 텍스트 적용',
    cancel: '이미지 편집 취소',
  },
] as const;
type PendingField = (typeof pendingFields)[number];

type EditorElement = HTMLElement & {
  editor: { commands: { setTextSelection: (at: number) => void; setNodeSelection: (at: number) => void } };
};

/** Opens the link or image fields for descriptionWithImageAndLink and types a value without applying it. */
export function fillPendingFields(field: PendingField) {
  const { editor } = document.querySelector<EditorElement>('.ProseMirror')!;
  act(() => {
    if (field.target === 'link') editor.commands.setTextSelection(6);
    else editor.commands.setNodeSelection(0);
  });
  fireEvent.click(screen.getByRole('button', { name: field.open }));
  fireEvent.change(screen.getByLabelText(field.label), { target: { value: field.value } });
}
