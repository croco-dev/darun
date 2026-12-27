import { describe, expect, it } from 'vitest';
import { formatTierParam, getAppDetailTitle, getTierLabel, isTierRaised, parseTierParam } from './tier';

describe('tier labels', () => {
  it('names an app without a tier row differently from an app reviewed as having no tier', () => {
    expect(getTierLabel(null)).toBe('검토 전');
    expect(getTierLabel(0)).toBe('티어 없음');
    expect([1, 2, 3].map(getTierLabel)).toEqual(['1티어', '2티어', '3티어']);
  });

  it.each([
    [1, 'Example - 1티어'],
    [3, 'Example - 3티어'],
    [0, 'Example'],
    [null, 'Example'],
  ] as const)('titles an app with tier %s as %s without the words for a missing tier', (tier, title) => {
    expect(getAppDetailTitle('Example', tier)).toBe(title);
    expect(getAppDetailTitle('Example', tier)).not.toContain('티어 없음');
    expect(getAppDetailTitle('Example', tier)).not.toContain('검토 전');
  });
});

it.each([
  [2, 1, true],
  [0, 3, true],
  [1, 2, false],
  [3, 0, false],
])('reads a change from tier %s to %s as raised: %s', (previous, next, raised) => {
  expect(isTierRaised(previous, next)).toBe(raised);
});

describe('tier URL parameter', () => {
  it.each([
    ['pending', null],
    ['0', 0],
    ['1', 1],
    ['3', 3],
  ] as const)('reads %s', (value, tier) => {
    expect(parseTierParam(value)).toBe(tier);
    expect(formatTierParam(tier)).toBe(value);
  });

  it.each([undefined, '', '4', '-1', '01', '1.5', 'Pending', ['1'], 1])('ignores %s', value => {
    expect(parseTierParam(value)).toBeUndefined();
  });
});
