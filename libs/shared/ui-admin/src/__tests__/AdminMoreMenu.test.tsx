import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminModal } from '../AdminModal';
import { AdminMoreMenu, AdminMoreMenuItem } from '../AdminMoreMenu';

const trigger = () => screen.getByLabelText('소개 도구 더보기', { selector: 'summary' });

function openMenuAndFocus(name: string) {
  const details = trigger().closest('details');
  if (!details) throw new Error('menu is not rendered in a details element');
  details.open = true;
  const item = screen.getByRole('button', { name });
  item.focus();
  return { details, item };
}

describe('AdminMoreMenu focus', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    document.body.style.overflow = '';
  });

  it('closes the menu and moves focus to its trigger when an item is chosen', () => {
    render(
      <AdminMoreMenu label="소개 도구 더보기">
        <AdminMoreMenuItem>변경 이력</AdminMoreMenuItem>
      </AdminMoreMenu>
    );
    const { details, item } = openMenuAndFocus('변경 이력');

    fireEvent.click(item);

    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(trigger());
  });

  it('closes the menu and moves focus to its trigger on Escape', () => {
    render(
      <AdminMoreMenu label="소개 도구 더보기">
        <AdminMoreMenuItem>변경 이력</AdminMoreMenuItem>
      </AdminMoreMenu>
    );
    const { details, item } = openMenuAndFocus('변경 이력');

    fireEvent.keyDown(item, { key: 'Escape' });

    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(trigger());
  });

  it('returns focus to the trigger after closing a dialog opened from an item', () => {
    vi.useFakeTimers();
    function MenuWithDialog() {
      const [opened, setOpened] = useState(false);
      return (
        <>
          <AdminMoreMenu label="소개 도구 더보기">
            <AdminMoreMenuItem onClick={() => setOpened(true)}>변경 이력</AdminMoreMenuItem>
          </AdminMoreMenu>
          <AdminModal opened={opened} onClose={() => setOpened(false)} title="상품 소개 변경 이력">
            <button type="button">이력 새로고침</button>
          </AdminModal>
        </>
      );
    }
    render(<MenuWithDialog />);
    const { item } = openMenuAndFocus('변경 이력');

    fireEvent.click(item);
    act(() => vi.runAllTimers());
    expect(screen.getByRole('dialog', { name: '상품 소개 변경 이력' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    act(() => vi.runAllTimers());

    expect(screen.queryByRole('dialog', { name: '상품 소개 변경 이력' })).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });
});
