import { ProductSearchMatchField, type ProductSearchMatch } from '@darun/search-domain';
import type { SearchableProductSchema } from '../entities/SearchableProductSchema';

export const searchMatchPaths = ['name', 'summary', 'description', 'tags', 'categoryText'] as const;
type SearchMatchPath = (typeof searchMatchPaths)[number];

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

export function pickProductSearchMatch(
  product: SearchableProductSchema & SearchMatchMetadata
): ProductSearchMatch | undefined {
  if (!product.highlights?.length) return;
  const sources: Record<SearchMatchPath, readonly (string | undefined)[]> = {
    name: [product.name],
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

    // Search indexing is asynchronous. The passage must still exist in the fetched Mongo document.
    const passage = texts.map(text => text.value).join('');
    if (!sources[field].some(value => value?.includes(passage))) continue;

    return {
      field: matchFields[field],
      excerpt: excerptFromPassage(texts, hitIndex),
      passage,
    };
  }
}
