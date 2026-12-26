// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { useDiscardConfirmation } from '../UnsavedChangesGuard';

afterEach(cleanup);

function SwitchingEditor() {
  const [text, setText] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(text !== '');
  return (
    <>
      <input aria-label="이름" ref={field} value={text} onChange={event => setText(event.target.value)} />
      <button
        type="button"
        onClick={() =>
          confirmDiscard(() => {
            setText('');
            field.current?.focus();
          })
        }
      >
        다른 항목
      </button>
      {discardGuard}
    </>
  );
}

const field = () => screen.getByLabelText<HTMLInputElement>('이름');
const switchItem = () => {
  const button = screen.getByRole('button', { name: '다른 항목' });
  button.focus();
  fireEvent.click(button);
};

describe('useDiscardConfirmation', () => {
  it('runs the action at once while nothing is unsaved', () => {
    render(<SwitchingEditor />);
    switchItem();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(field());
  });

  it('keeps the input when the user goes on editing, by button or Escape', () => {
    render(<SwitchingEditor />);
    fireEvent.change(field(), { target: { value: '초안' } });
    switchItem();
    fireEvent.click(screen.getByRole('button', { name: '계속 수정' }));
    switchItem();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(field().value).toBe('초안');
  });

  it('leaves focus where the confirmed action put it', () => {
    render(<SwitchingEditor />);
    fireEvent.change(field(), { target: { value: '초안' } });
    switchItem();
    fireEvent.click(screen.getByRole('button', { name: '변경 내용 버리기' }));
    expect(field().value).toBe('');
    expect(document.activeElement).toBe(field());
  });
});
