import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import { AdminCheckbox } from '../AdminCheckbox';

describe('AdminCheckbox', () => {
  afterEach(() => {
    cleanup();
  });

  it('generates an id and links label with htmlFor when no id is passed', () => {
    render(<AdminCheckbox label="동의합니다" />);

    const checkbox = screen.getByRole('checkbox');
    const label = screen.getByText('동의합니다').closest('label')!;

    expect(checkbox.id).toBeTruthy();
    expect(label.getAttribute('for')).toBe(checkbox.id);

    // Clicking the label toggles the checkbox
    expect((checkbox as HTMLInputElement).checked).toBe(false);
    fireEvent.click(label);
    expect((checkbox as HTMLInputElement).checked).toBe(true);
  });

  it('preserves explicitly passed id and connects label', () => {
    render(<AdminCheckbox id="custom-checkbox-id" label="사용자 정의 ID" />);

    const checkbox = screen.getByRole('checkbox');
    const label = screen.getByText('사용자 정의 ID').closest('label')!;

    expect(checkbox.id).toBe('custom-checkbox-id');
    expect(label.getAttribute('for')).toBe('custom-checkbox-id');
  });

  it('applies disabled styling to label when disabled is true', () => {
    render(<AdminCheckbox label="비활성화 체크박스" disabled />);

    const checkbox = screen.getByRole('checkbox');
    const text = screen.getByText('비활성화 체크박스');

    expect((checkbox as HTMLInputElement).disabled).toBe(true);
    expect(text.closest('label')!.className).toContain('cursor-not-allowed');
    expect(text.className).toContain('opacity-50');
  });

  it('makes the whole 40px touch row the label, so tapping beside the text toggles the box', () => {
    render(<AdminCheckbox label="공개" />);

    const checkbox = screen.getByRole('checkbox', { name: '공개' }) as HTMLInputElement;
    const row = checkbox.closest('label')!;

    expect(row.className).toContain('min-h-10');
    fireEvent.click(row);
    expect(checkbox.checked).toBe(true);
  });
});
