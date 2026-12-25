/** An app name and a screen name live in different columns, so each word is looked up on its own. */
export function searchWords(query: string): string[] {
  return [...new Set(query.split(/\s+/).filter(Boolean))];
}
