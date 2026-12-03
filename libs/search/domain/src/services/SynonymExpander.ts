import { SEARCH_SYNONYM_MAP } from './SearchSynonyms';

const MAX_ADDED_CHARACTERS = 2048;
const MAX_ADDED_WORDS = 512;

export class SynonymExpander {
  private readonly synonymsByTerm: ReadonlyMap<string, readonly string[]>;
  private readonly termLengths: number[];

  constructor(
    groups: readonly (readonly string[])[] = Object.entries(SEARCH_SYNONYM_MAP).map(([term, synonyms]) => [
      term,
      ...synonyms,
    ])
  ) {
    this.synonymsByTerm = createSynonymsByTerm(groups);
    this.termLengths = Array.from(new Set(Array.from(this.synonymsByTerm.keys(), term => term.split(' ').length))).sort(
      (a, b) => b - a
    );
  }

  expand(query: string): string {
    const tokens = query.split(/\s+/).filter(Boolean);
    const normalizedTokens = tokens.map(token => token.toLowerCase());
    const expandedTerms = new Map<string, string>();
    let addedCharacters = 0;
    let addedWords = 0;

    for (let index = 0; index < tokens.length;) {
      let matchedLength = 1;
      let synonyms: readonly string[] = [];

      for (const length of this.termLengths) {
        if (index + length > tokens.length) continue;

        const term = normalizedTokens.slice(index, index + length).join(' ');
        const match = this.synonymsByTerm.get(term);
        if (match === undefined) continue;

        matchedLength = length;
        synonyms = match;
        break;
      }

      const originalTerm = tokens.slice(index, index + matchedLength).join(' ');
      const originalKey = originalTerm.toLowerCase();
      if (!expandedTerms.has(originalKey)) expandedTerms.set(originalKey, originalTerm);
      for (const term of synonyms) {
        const key = term.toLowerCase();
        if (expandedTerms.has(key)) continue;
        const wordCount = term.split(' ').length;
        if (addedCharacters + term.length + 1 > MAX_ADDED_CHARACTERS || addedWords + wordCount > MAX_ADDED_WORDS) {
          continue;
        }
        expandedTerms.set(key, term);
        addedCharacters += term.length + 1;
        addedWords += wordCount;
      }
      index += matchedLength;
    }

    return Array.from(expandedTerms.values()).join(' ');
  }
}

function createSynonymsByTerm(groups: readonly (readonly string[])[]): ReadonlyMap<string, readonly string[]> {
  const synonymsByTerm = new Map<string, string[]>();

  for (const group of groups) {
    const terms = group.map(term => term.trim().split(/\s+/).join(' '));

    for (const term of terms) {
      synonymsByTerm.set(
        term.toLowerCase(),
        terms.filter(synonym => synonym !== term)
      );
    }
  }

  return synonymsByTerm;
}
