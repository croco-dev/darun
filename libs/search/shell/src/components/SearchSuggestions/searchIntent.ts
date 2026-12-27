import { matchRegisteredName } from '@darun/search-domain/names';

export type SearchIntent = { kind: 'compare'; first: string; second: string } | { kind: 'alternatives'; name: string };

const VERSUS = new Set(['vs', 'vs.', 'versus']);
const ALTERNATIVE = new Set(['alternative', 'alternatives']);
const KOREAN_ALTERNATIVE_SUFFIXES = ['대안', '대체재', '대체 서비스', '대체서비스'];

/**
 * Reads "A vs B" and "alternatives to A", which name services instead of being the name of one.
 * The query can come from a shared address at any length, so it is read word by word in one pass:
 * a pattern that backtracks over long runs of spaces would freeze the page.
 */
export function parseSearchIntent(query: string): SearchIntent | null {
  const words = query.normalize('NFC').trim().split(/\s+/);
  const lower = words.map(word => word.toLowerCase());

  const versus = lower.findIndex((word, index) => index > 0 && VERSUS.has(word));
  if (versus > 0 && versus < words.length - 1) {
    const second = words.slice(versus + 1);
    if (second.length > 1 && second.at(-1) === '비교') second.pop();
    return { kind: 'compare', first: words.slice(0, versus).join(' '), second: second.join(' ') };
  }

  const name = readAlternativesOf(words, lower);
  return name ? { kind: 'alternatives', name } : null;
}

function readAlternativesOf(words: readonly string[], lower: readonly string[]): string | undefined {
  const text = words.join(' ');
  const suffix = KOREAN_ALTERNATIVE_SUFFIXES.find(ending => text.endsWith(ending));
  if (suffix) return text.slice(0, -suffix.length).trim();
  if (ALTERNATIVE.has(lower[0]) && (lower[1] === 'to' || lower[1] === 'for')) return words.slice(2).join(' ');
  if (ALTERNATIVE.has(lower[lower.length - 1])) return words.slice(0, -1).join(' ');
  return undefined;
}

/** True when the reader typed the service's own name, not just something the search happened to match. */
export const isNamedBy = (product: { name: string; slug: string }, name: string) =>
  product.slug === name.toLowerCase() || matchRegisteredName([product.name], name) > 0;

/** The product registered under exactly this name, or the best search match when none is. */
export function pickNamedProduct<T extends { name: string; slug: string }>(
  products: readonly T[],
  name: string
): T | undefined {
  const slug = name.toLowerCase();
  return (
    products.find(product => product.slug === slug || matchRegisteredName([product.name], name) === 2) ??
    products.find(product => matchRegisteredName([product.name], name) === 1) ??
    products[0]
  );
}
