import { describe, expect, it } from 'vitest';
import { pickProductSearchMatch, type SearchMatchMetadata } from './productSearchMatch';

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
  const product = { name: 'Workspace', summary: '', tags: [], highlights };

  it.each(['Paperworkflows', 'Paper.workflows', 'Paper_workflows', 'Paper’workflows'])(
    'omits a passage whose indexed hit became part of %s',
    word => {
      expect(pickProductSearchMatch({ ...product, categoryText: [`Tools for ${word}`] })).toBeUndefined();
    }
  );

  it('retains the passage when the hit still ends at a word boundary', () => {
    expect(pickProductSearchMatch({ ...product, categoryText: ['Tools for Paper and notes'] })).toEqual({
      field: 'CATEGORY',
      excerpt: 'Tools for Paper',
      sourceText: 'Tools for Paper and notes',
    });
  });
});
