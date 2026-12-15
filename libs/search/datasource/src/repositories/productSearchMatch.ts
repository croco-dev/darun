/// <reference lib="es2022.intl" />

import { ProductSearchMatchField, type ProductSearchMatch } from '@darun/search-domain';
import type { SearchableProductSchema } from '../entities/SearchableProductSchema';

export const searchMatchPaths = ['name', 'previousNames', 'summary', 'description', 'tags', 'categoryText'] as const;
type SearchMatchPath = (typeof searchMatchPaths)[number];

/**
 * An index built before previous names existed cannot answer or highlight that
 * path. Keep searching the other fields until the index mapping is updated.
 */
export function searchMatchPathsFor(includePreviousNames: boolean): readonly SearchMatchPath[] {
  return includePreviousNames ? searchMatchPaths : searchMatchPaths.filter(path => path !== 'previousNames');
}

type Highlight = {
  path: string;
  score: number;
  texts: { type: 'hit' | 'text'; value: string }[];
};

export type SearchMatchMetadata = {
  highlights?: Highlight[];
};

const matchFields: Record<SearchMatchPath, ProductSearchMatchField> = {
  name: ProductSearchMatchField.NAME,
  previousNames: ProductSearchMatchField.PREVIOUS_NAME,
  summary: ProductSearchMatchField.SUMMARY,
  description: ProductSearchMatchField.DESCRIPTION,
  tags: ProductSearchMatchField.TAG,
  categoryText: ProductSearchMatchField.CATEGORY,
};

function excerptFromPassage(texts: Highlight['texts'], hitIndex: number) {
  const before = Array.from(
    texts
      .slice(0, hitIndex)
      .map(text => text.value)
      .join('')
  );
  const after = Array.from(
    texts
      .slice(hitIndex)
      .map(text => text.value)
      .join('')
  );
  const leading = before.length > 35 ? ['…', ...before.slice(-35)] : before;
  const trailingLength = 120 - leading.length;
  const trailing = after.length > trailingLength ? [...after.slice(0, trailingLength - 1), '…'] : after;
  return [...leading, ...trailing].join('').replace(/\s+/g, ' ').trim();
}

const wordSegmenter = new Intl.Segmenter('und', { granularity: 'word' });
const tokenStart = /^[\p{L}\p{M}\p{N}\p{Pc}\p{Cf}]/u;
const tokenEnd = /[\p{L}\p{M}\p{N}\p{Pc}\p{Cf}]$/u;

function matchesPassage(source: string, passage: string, firstHit: number, lastHit: number): boolean {
  if (source === passage) return true;

  const segments = wordSegmenter.segment(source);
  let offset = source.indexOf(passage);
  while (offset !== -1) {
    const end = offset + passage.length;
    const first = segments.containing(offset + firstHit);
    const last = segments.containing(offset + lastHit);
    // ICU can split an uninterrupted run in scripts that the search analyzer keeps together.
    const startsInsideWord =
      (first?.isWordLike && first.index < offset) ||
      (firstHit === 0 && tokenEnd.test(source.slice(Math.max(0, offset - 2), offset)) && tokenStart.test(passage));
    const endsInsideWord =
      (last?.isWordLike && last.index + last.segment.length > end) ||
      (lastHit === passage.length - 1 && tokenEnd.test(passage) && tokenStart.test(source.slice(end, end + 2)));
    if (!startsInsideWord && !endsInsideWord) return true;
    offset = source.indexOf(passage, offset + 1);
  }
  return false;
}

export function pickProductSearchMatch(
  product: Pick<SearchableProductSchema, SearchMatchPath> & SearchMatchMetadata
): ProductSearchMatch | undefined {
  if (!product.highlights?.length) return;
  const sources: Record<SearchMatchPath, readonly (string | undefined)[]> = {
    name: [product.name],
    previousNames: product.previousNames ?? [],
    summary: [product.summary],
    description: [product.description],
    tags: product.tags ?? [],
    categoryText: product.categoryText ?? [],
  };

  for (const { path, texts } of [...product.highlights].sort((a, b) => b.score - a.score)) {
    const field = searchMatchPaths.find(candidate => candidate === path);
    if (!field) continue;

    const hitIndex = texts.findIndex(text => text.type === 'hit' && text.value.trim());
    if (hitIndex === -1) continue;

    // An older highlight may still be a substring of a newly extended token.
    const passage = texts.map(text => text.value).join('');
    const firstHit = texts.slice(0, hitIndex).reduce((length, text) => length + text.value.length, 0);
    let lastHit = passage.length - 1;
    for (let index = texts.length - 1; index > hitIndex; index--) {
      const text = texts[index];
      if (text.type === 'hit' && text.value.trim()) break;
      lastHit -= text.value.length;
    }
    const sourceText = sources[field].find(
      value => value !== undefined && matchesPassage(value, passage, firstHit, lastHit)
    );
    if (sourceText === undefined) continue;

    return {
      field: matchFields[field],
      excerpt: excerptFromPassage(texts, hitIndex),
      sourceText,
    };
  }
}
