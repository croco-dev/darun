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

/** "Notion (노션)" answers to "Notion", "노션", and the full name. */
const spokenNames = (name: string) =>
  [name, ...name.split(/[()]/)].map(part => part.normalize('NFC').trim().toLowerCase()).filter(Boolean);

export function pickNamedProduct<T extends { name: string; slug: string }>(
  products: readonly T[],
  name: string
): T | undefined {
  const wanted = name.toLowerCase();
  return products.find(product => product.slug === wanted || spokenNames(product.name).includes(wanted)) ?? products[0];
}
