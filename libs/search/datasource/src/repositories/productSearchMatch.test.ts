import { describe, expect, it } from 'vitest';
import { pickProductSearchMatch, searchMatchPathsFor, type SearchMatchMetadata } from './productSearchMatch';

describe('search matches from an asynchronously refreshed index', () => {
  const highlights: SearchMatchMetadata['highlights'] = [
    {
      path: 'categoryText',
      score: 3,
      texts: [
        { type: 'text', value: 'Tools for ' },
        { type: 'hit', value: 'Paper' },
      ],
    },
  ];
  const product = { name: 'Workspace', previousNames: [], summary: '', tags: [], categoryText: [], highlights };

  it('drops the previous-name path when the index mapping predates it', () => {
    expect(searchMatchPathsFor(true)).toContain('previousNames');
    expect(searchMatchPathsFor(false)).toEqual(['name', 'summary', 'description', 'tags', 'categoryText']);
  });

  it.each(['Paperworkflows', 'Paper.workflows', 'Paper_workflows', 'Paper’workflows'])(
    'omits a passage whose indexed hit became part of %s',
    word => {
      expect(pickProductSearchMatch({ ...product, categoryText: [`Tools for ${word}`] })).toBeUndefined();
    }
  );

  it('omits an extended hit even when the old passage includes the connecting punctuation', () => {
    const original = {
      ...product,
      highlights: highlights?.map(highlight => ({
        ...highlight,
        texts: [...highlight.texts, { type: 'text' as const, value: '.' }],
      })),
    };
    expect(pickProductSearchMatch({ ...original, categoryText: ['Tools for Paper.workflows'] })).toBeUndefined();
    expect(pickProductSearchMatch({ ...original, categoryText: ['Tools for Paper. See the guide.'] })).toMatchObject({
      excerpt: 'Tools for Paper.',
    });
  });

  it('reports the matched previous name as evidence', () => {
    const previousNames = ['Example Notes'];
    expect(
      pickProductSearchMatch({
        ...product,
        previousNames,
        highlights: [
          {
            path: 'previousNames',
            score: 9,
            texts: [
              { type: 'hit', value: 'Example' },
              { type: 'text', value: ' Notes' },
            ],
          },
        ],
      })
    ).toEqual({ field: 'PREVIOUS_NAME', excerpt: 'Example Notes', sourceText: 'Example Notes' });
  });

  it('retains the passage when the hit still ends at a word boundary', () => {
    expect(pickProductSearchMatch({ ...product, categoryText: ['Tools for Paper and notes'] })).toEqual({
      field: 'CATEGORY',
      excerpt: 'Tools for Paper',
      sourceText: 'Tools for Paper and notes',
    });
  });

  it.each([
    ['カメラ', 'カメラアプリ', 'カメラ アプリ'],
    ['アプリ', 'カメラアプリ', 'カメラ アプリ'],
    ['ภาษา', 'ภาษาไทย', 'ภาษา ไทย'],
  ])('checks a complete hit when locale segmentation splits %s from a longer token', (hit, joined, separate) => {
    const match = {
      ...product,
      highlights: [{ path: 'categoryText', score: 3, texts: [{ type: 'hit' as const, value: hit }] }],
    };

    expect(pickProductSearchMatch({ ...match, categoryText: [joined] })).toBeUndefined();
    expect(pickProductSearchMatch({ ...match, categoryText: [separate] })).toMatchObject({ excerpt: hit });
  });
});
