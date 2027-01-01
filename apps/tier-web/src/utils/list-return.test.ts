// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import { readListReturn, saveListReturn } from './list-return';

beforeEach(() => window.sessionStorage.clear());

it.each([
  ['/', '/'],
  ['/?tier=2', '/?tier=2'],
  ['/new', '/new'],
  ['/apps?q=foo', '/apps?q=foo'],
  ['/changes?month=2026-11', '/changes?month=2026-11'],
  ['/admin', '/apps'],
  ['//evil.test/apps', '/apps'],
  ['https://evil.test/apps', '/apps'],
  ['https://evil.test/changes?month=2026-11', '/apps'],
])('returns from the detail page to %s as %s', (saved, expected) => {
  saveListReturn('app-1', saved);
  expect(readListReturn('app-1')).toBe(expected);
});

it('falls back to the full list without a saved list or with broken storage data', () => {
  expect(readListReturn('app-1')).toBe('/apps');
  window.sessionStorage.setItem('tier:list-return', '{not json');
  expect(readListReturn('app-1')).toBe('/apps');
});
