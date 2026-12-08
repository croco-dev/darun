import { describe, expect, it } from 'vitest';
import tailwindConfig from '../../../../../tailwind.config';
import { cn } from './utils';

describe('cn', () => {
  it('merges class strings and resolves tailwind conflicts', () => {
    expect(cn('px-2 py-1', 'px-4', 'text-sm')).toBe('py-1 px-4 text-sm');
  });

  it('ignores falsy inputs', () => {
    expect(cn('base', false && 'hidden', null, undefined, 'visible')).toBe('base visible');
  });

  it('handles conditional arrays', () => {
    expect(cn(['block', { 'text-red-500': true, 'text-blue-500': false }])).toBe('block text-red-500');
  });
});

describe('cn with the project scales', () => {
  it.each([
    ['shadow-card', 'shadow-none', 'shadow-none'],
    ['shadow-button', 'shadow-lg', 'shadow-lg'],
    ['rounded-card', 'rounded-xl', 'rounded-xl'],
    ['rounded-xl', 'rounded-card-lg', 'rounded-card-lg'],
    ['text-2xs', 'text-sm', 'text-sm'],
    ['text-dark-600', 'text-muted-foreground', 'text-muted-foreground'],
  ])('lets %s be overridden by %s', (base, override, expected) => {
    expect(cn(base, override)).toBe(expected);
  });

  it('keeps a size and a semantic color together', () => {
    expect(cn('text-2xs', 'text-muted-foreground')).toBe('text-2xs text-muted-foreground');
  });
});

describe('cn and the root tailwind config', () => {
  const scale = (prefix: string, keys: string[]) => keys.map(key => (key === 'DEFAULT' ? prefix : `${prefix}-${key}`));
  const theme = tailwindConfig.theme?.extend ?? {};

  it.each([
    ...scale('shadow', Object.keys(theme.boxShadow ?? {})).map(name => [name, 'shadow-none']),
    ...scale('rounded', Object.keys(theme.borderRadius ?? {})).map(name => [name, 'rounded-none']),
    ...scale('text', Object.keys(theme.fontSize ?? {})).map(name => [name, 'text-base']),
  ])('lets the configured %s be overridden by %s', (configured, override) => {
    expect(cn(configured, override)).toBe(override);
  });
});
