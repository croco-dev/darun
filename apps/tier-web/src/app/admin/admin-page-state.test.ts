import { describe, expect, test } from 'vitest';
import {
  ADMIN_PAGE_SIZE,
  buildAdminPageHref,
  escapeAdminSearchQuery,
  getAdminPageRange,
  getAdminPaginationMeta,
  normalizeAdminPageState,
} from './admin-page-state';

describe('normalizeAdminPageState', () => {
  test('trims query and defaults invalid page', () => {
    expect(normalizeAdminPageState({ query: '  Slack  ', page: '-2' })).toEqual({
      query: 'Slack',
      page: 1,
      pageSize: ADMIN_PAGE_SIZE,
      tier: null,
      sort: 'name',
    });
  });

  test('composes a query typed as separate Hangul letters', () => {
    const query = '토스'.normalize('NFD');
    expect(normalizeAdminPageState({ query }).query).toBe('토스');
    expect(buildAdminPageHref({ query })).toBe(buildAdminPageHref({ query: '토스' }));
  });

  test('ignores array search params', () => {
    expect(normalizeAdminPageState({ query: ['foo'], page: ['3'], filter: ['all'], sort: ['recent'] })).toEqual({
      query: '',
      page: 1,
      pageSize: ADMIN_PAGE_SIZE,
      tier: null,
      sort: 'name',
    });
  });

  test.each([
    [undefined, null],
    ['pending', null],
    ['unassigned', null],
    ['tier-1', null],
    ['4', null],
    ['01', null],
    ['all', 'all'],
    ['0', 0],
    ['1', 1],
    ['2', 2],
    ['3', 3],
  ] as const)('opens filter %s as %s, defaulting to apps not reviewed yet', (filter, tier) => {
    expect(normalizeAdminPageState({ filter }).tier).toBe(tier);
  });

  test('sorts by name unless the most recently added apps are requested', () => {
    expect(normalizeAdminPageState({ sort: 'recent' }).sort).toBe('recent');
    expect(normalizeAdminPageState({ sort: 'created' }).sort).toBe('name');
  });
});

describe('buildAdminPageHref', () => {
  test('omits default values', () => {
    expect(buildAdminPageHref({ query: '', page: 1 })).toBe('/admin');
    expect(buildAdminPageHref({ query: '  Figma  ', page: 1 })).toBe('/admin?query=Figma');
    expect(buildAdminPageHref({ query: 'Figma', page: 2 })).toBe('/admin?query=Figma&page=2');
    expect(buildAdminPageHref({ query: 'Figma', page: 2, tier: 'all' })).toBe('/admin?query=Figma&filter=all&page=2');
    expect(buildAdminPageHref({ tier: 0, sort: 'recent' })).toBe('/admin?filter=0&sort=recent');
  });

  test('round-trips every filter through the URL', () => {
    for (const tier of [null, 'all', 0, 1, 2, 3] as const) {
      const href = buildAdminPageHref({ tier, sort: 'recent' });
      const params = new URL(href, 'https://tier.invalid').searchParams;
      expect(
        normalizeAdminPageState({ filter: params.get('filter') ?? undefined, sort: params.get('sort') ?? undefined })
      ).toMatchObject({ tier, sort: 'recent' });
    }
  });
});

describe('getAdminPageRange', () => {
  test('returns inclusive range for Supabase', () => {
    expect(getAdminPageRange(2)).toEqual({
      from: ADMIN_PAGE_SIZE,
      to: ADMIN_PAGE_SIZE * 2 - 1,
    });
  });
});

describe('getAdminPaginationMeta', () => {
  test('handles empty and populated datasets', () => {
    expect(getAdminPaginationMeta(0, 1)).toEqual({
      currentPage: 1,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
      start: 0,
      end: 0,
    });

    expect(getAdminPaginationMeta(60, 3)).toEqual({
      currentPage: 3,
      totalPages: 3,
      hasPreviousPage: true,
      hasNextPage: false,
      start: 51,
      end: 60,
    });
  });
});

describe('escapeAdminSearchQuery', () => {
  test('escapes wildcard characters', () => {
    expect(escapeAdminSearchQuery('100%_match\\test')).toBe('100\\%\\_match\\\\test');
  });
});
