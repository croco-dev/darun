import { matchRegisteredName } from '@darun/search-domain/names';

export type SearchIntent = { kind: 'compare'; first: string; second: string } | { kind: 'alternatives'; name: string };

const COMPARE = /^(.+?)\s+(?:vs\.?|versus)\s+(.+?)(?:\s+비교)?$/i;
const ALTERNATIVES = [
  /^(.+?)\s*(?:대안|대체재|대체\s*서비스)$/,
  /^alternatives?\s+(?:to|for)\s+(.+)$/i,
  /^(.+?)\s+alternatives?$/i,
];

/** Reads "A vs B" and "alternatives to A", which name services instead of being the name of one. */
export function parseSearchIntent(query: string): SearchIntent | null {
  const text = query.normalize('NFC').trim();
  const compare = COMPARE.exec(text);
  if (compare) return { kind: 'compare', first: compare[1].trim(), second: compare[2].trim() };
  for (const pattern of ALTERNATIVES) {
    const name = pattern.exec(text)?.[1].trim();
    if (name) return { kind: 'alternatives', name };
  }
  return null;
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
