import { describe, expect, test } from 'vitest';
import { parseAppleSearchResponse, parseAppStoreKeyword } from './app-store-search';

describe('parseAppStoreKeyword', () => {
  test('trims valid keywords and rejects invalid input', () => {
    expect(parseAppStoreKeyword('  생산성  ')).toBe('생산성');
    expect(parseAppStoreKeyword('a'.repeat(100))).toBe('a'.repeat(100));
    expect(parseAppStoreKeyword(' ')).toBeNull();
    expect(parseAppStoreKeyword('a'.repeat(101))).toBeNull();
    expect(parseAppStoreKeyword(123)).toBeNull();
  });
});

describe('parseAppleSearchResponse', () => {
  test('validates and maps Apple results', () => {
    expect(
      parseAppleSearchResponse({
        resultCount: 1,
        results: [
          {
            trackId: 123456789,
            trackName: '테스트 앱',
            description: '앱 설명',
            artworkUrl512: 'https://example.com/icon.png',
            bundleId: 'ignored.extra.field',
          },
        ],
      })
    ).toEqual([
      {
        app_store_id: 'id123456789',
        name: '테스트 앱',
        description: '앱 설명',
        icon_url: 'https://example.com/icon.png',
      },
    ]);
  });

  test('accepts an empty result set', () => {
    expect(parseAppleSearchResponse({ resultCount: 0, results: [] })).toEqual([]);
  });

  test('keeps valid results when optional fields are absent', () => {
    expect(
      parseAppleSearchResponse({
        resultCount: 2,
        results: [
          { trackId: 123456789, trackName: '코레일톡' },
          { trackId: 'invalid', trackName: '잘못된 결과' },
        ],
      })
    ).toEqual([
      {
        app_store_id: 'id123456789',
        name: '코레일톡',
        description: '',
        icon_url: '',
      },
    ]);
  });

  test('rejects malformed envelopes', () => {
    expect(parseAppleSearchResponse({ resultCount: 1 })).toBeNull();
    expect(parseAppleSearchResponse(null)).toBeNull();
  });
});

describe('rows an App Store result can become', () => {
  test('keeps only https icons, caps the description and drops names longer than the stored limit', () => {
    expect(
      parseAppleSearchResponse({
        results: [
          { trackId: 1, trackName: 'http 아이콘', artworkUrl512: 'http://is1.mzstatic.com/icon.png' },
          { trackId: 2, trackName: '긴 설명', description: '가'.repeat(10_001) },
          { trackId: 3, trackName: '가'.repeat(501) },
          { trackId: 4, trackName: '가'.repeat(500), description: '가'.repeat(10_000) },
        ],
      })
    ).toEqual([
      { app_store_id: 'id1', name: 'http 아이콘', description: '', icon_url: '' },
      { app_store_id: 'id2', name: '긴 설명', description: '가'.repeat(10_000), icon_url: '' },
      { app_store_id: 'id4', name: '가'.repeat(500), description: '가'.repeat(10_000), icon_url: '' },
    ]);
  });
});

test('does not split an emoji when the description is cut to the stored length', () => {
  const description = `${'가'.repeat(9_999)}😀😀`;
  const [app] = parseAppleSearchResponse({ results: [{ trackId: 7, trackName: 'emoji', description }] }) ?? [];
  expect(Array.from(app.description)).toHaveLength(10_000);
  expect(app.description.endsWith('😀')).toBe(true);
  expect(app.description.isWellFormed()).toBe(true);
});
