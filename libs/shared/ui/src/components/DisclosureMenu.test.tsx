import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DisclosureMenu } from './DisclosureMenu';

afterEach(cleanup);

// WebKit gives focus to the closest focusable ancestor instead of the pressed button or link.
function pressInWebKit(target: HTMLElement) {
  fireEvent.pointerDown(target);
  act(() => {
    const focusable = target.parentElement?.closest<HTMLElement>('[tabindex]');
    if (focusable) focusable.focus();
    else (document.activeElement as HTMLElement | null)?.blur();
  });
  fireEvent.pointerUp(target);
  if (!target.closest('[hidden]')) fireEvent.click(target);
}

function renderMenu(onCopy = vi.fn()) {
  render(
    <div role="group" tabIndex={-1} aria-label="links">
      <DisclosureMenu trigger="More">
        <button type="button" onClick={onCopy}>
          Copy link
        </button>
      </DisclosureMenu>
      <button type="button">Outside</button>
    </div>
  );
  const trigger = screen.getByRole('button', { name: 'More' });
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  return { trigger, onCopy };
}

describe('DisclosureMenu', () => {
  it('runs the pressed item when the browser does not focus it', () => {
    const { trigger, onCopy } = renderMenu();
    pressInWebKit(screen.getByRole('button', { name: 'Copy link' }));

    expect(onCopy).toHaveBeenCalledOnce();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  it('stays closed after its button is pressed again when the browser does not focus the button', () => {
    const { trigger } = renderMenu();
    pressInWebKit(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes when something outside is pressed', () => {
    const { trigger } = renderMenu();
    pressInWebKit(screen.getByRole('button', { name: 'Outside' }));

    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes when keyboard focus leaves it or Escape is pressed', () => {
    const { trigger } = renderMenu();
    act(() => screen.getByRole('button', { name: 'Outside' }).focus());
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Copy link' }), { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });
});
