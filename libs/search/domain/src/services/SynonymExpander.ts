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
      const [matchedLength, synonyms] = this.findLongestMatch(normalizedTokens, index);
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

  private findLongestMatch(tokens: string[], index: number): readonly [number, readonly string[]] {
    for (const length of this.termLengths) {
      if (index + length > tokens.length) continue;
      const term = tokens.slice(index, index + length).join(' ');
      const synonyms = this.synonymsByTerm.get(term);
      if (synonyms !== undefined) return [length, synonyms];
    }
    return [1, []];
  }
}

function createSynonymsByTerm(groups: readonly (readonly string[])[]): ReadonlyMap<string, readonly string[]> {
  const synonymsByTerm = new Map<string, string[]>();

  for (const group of groups) {
    const terms = group.map(term => term.normalize('NFC').trim().replace(/\s+/g, ' '));

    for (const term of terms) {
      synonymsByTerm.set(
        term.toLowerCase(),
        terms.filter(synonym => synonym !== term)
      );
    }
  }

  return synonymsByTerm;
}
