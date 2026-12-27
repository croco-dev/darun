import { fireEvent } from '@testing-library/react';

/** jsdom does not submit a form on Enter; browsers click its submit button unless the keydown is prevented. */
export function pressEnter(input: HTMLElement, init: KeyboardEventInit = {}) {
  const proceeds = fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', ...init });
  const submit = input.closest('form')?.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (proceeds && submit) fireEvent.click(submit);
}
