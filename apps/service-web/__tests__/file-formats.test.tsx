// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';
import ko from '../messages/ko.json';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../app/getServerClient', () => ({ getClient: () => ({ query }) }));
vi.mock('@darun/ui-layout', () => ({ Layout: ({ children }: { children: ReactNode }) => children }));
vi.mock('../i18n/navigation', () => ({ Link: 'a' }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async ({ locale, namespace }: { locale: 'ko' | 'en'; namespace: 'FileFormats' | 'Common' }) =>
      createTranslator({ locale, messages: locale === 'ko' ? ko : en, namespace }),
  };
});

import FileFormatsPage from '../app/[locale]/file-formats/page';

async function open(searchParams: { extension?: string; action?: string }, locale = 'ko') {
  query.mockResolvedValue({ data: { productsByFileFormat: { formatKnown: true, products: [], nextAfter: null } } });
  render(await FileFormatsPage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve(searchParams) }));
  return {
    extension: screen.getByRole<HTMLInputElement>('textbox'),
    action: screen.getByRole<HTMLSelectElement>('combobox'),
  };
}

function describedBy(field: HTMLElement) {
  const id = field.getAttribute('aria-describedby');
  return id && document.getElementById(id)?.textContent;
}

afterEach(() => {
  cleanup();
  query.mockReset();
});

describe('file format search conditions', () => {
  it.each([
    ['ko', 'DELETE', '하려는 작업을 골라 주세요.'],
    ['en', 'edit', 'Choose an action.'],
    ['ko', undefined, '하려는 작업을 골라 주세요.'],
  ])(
    'asks only for the action in %s when a valid extension comes with the action %s',
    async (locale, value, message) => {
      const { extension, action } = await open({ extension: 'pdf', ...(value && { action: value }) }, locale);

      expect(extension.value).toBe('pdf');
      expect(extension.getAttribute('aria-invalid')).toBeNull();
      expect(describedBy(extension)).toBeNull();
      expect(action.getAttribute('aria-invalid')).toBe('true');
      expect(describedBy(action)).toBe(message);
      expect(document.activeElement).toBe(action);
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      // No action is picked for the visitor, and every supported one can be chosen.
      expect(action.value).toBe('');
      expect(action.required).toBe(true);
      expect([...action.options].filter(option => !option.disabled).map(option => option.value)).toEqual([
        'VIEW',
        'EDIT',
        'EXPORT',
      ]);
      expect(query).not.toHaveBeenCalled();
    }
  );

  it.each([
    ['p df', '확장자는 영문과 숫자 1~16자로 입력해 주세요. 예: .pdf'],
    ['', '확장자를 입력해 주세요. 예: .pdf'],
  ])('asks only for the extension and keeps the chosen action when the extension is "%s"', async (value, message) => {
    const { extension, action } = await open({ extension: value, action: 'EDIT' });

    expect(extension.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(extension)).toBe(message);
    expect(document.activeElement).toBe(extension);
    expect(action.value).toBe('EDIT');
    expect(action.getAttribute('aria-invalid')).toBeNull();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(query).not.toHaveBeenCalled();
  });

  it('explains both fields and starts at the extension when neither is valid', async () => {
    const { extension, action } = await open({ extension: 'p df', action: 'DELETE' });

    expect(describedBy(extension)).toContain('확장자는');
    expect(describedBy(action)).toContain('작업을');
    expect(document.activeElement).toBe(extension);
    expect(query).not.toHaveBeenCalled();
  });

  it('opens without errors or a lookup before any condition is given', async () => {
    const { action } = await open({});

    expect(action.value).toBe('VIEW');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it('looks up services once both conditions are valid', async () => {
    const { action } = await open({ extension: '.PDF', action: 'EXPORT' });

    expect(action.value).toBe('EXPORT');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0][0].variables).toMatchObject({ extension: '.PDF', action: 'EXPORT' });
  });
});
