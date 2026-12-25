import { expect, it } from 'vitest';
import { getMonogram } from '../lib/monogram';

it.each([
  [' notion ', 'N'],
  ['토스', '토'],
  ['🎨 Palette', '🎨'],
  ['  ', ''],
])('takes one whole character from %j', (name, expected) => {
  expect(getMonogram(name)).toBe(expected);
});
