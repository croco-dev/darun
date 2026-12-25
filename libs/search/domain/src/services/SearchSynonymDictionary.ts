import { Token } from 'typedi';

const MAX_GROUPS = 200;

export interface SearchSynonymGroup {
  id: string;
  version: number;
  terms: string[];
  previousTerms: string[] | null;
}

export interface SearchSynonymDictionary {
  revision: number;
  groups: SearchSynonymGroup[];
}

export interface SearchSynonymSnapshot {
  revision: number;
  terms: string[][];
}

export function activeSearchSynonymSnapshot(dictionary: SearchSynonymDictionary): SearchSynonymSnapshot {
  return {
    revision: dictionary.revision,
    terms: dictionary.groups.flatMap(group => (group.terms.length ? [group.terms] : [])),
  };
}

export interface SearchSynonymDictionaryRepository {
  readActive(): Promise<SearchSynonymSnapshot>;
  read(): Promise<SearchSynonymDictionary>;
  update(change: (current: SearchSynonymDictionary) => SearchSynonymDictionary): Promise<SearchSynonymDictionary>;
}

export const SearchSynonymDictionaryRepositoryToken = new Token<SearchSynonymDictionaryRepository>(
  'SearchSynonymDictionaryRepository'
);

export type SearchSynonymChange =
  | { kind: 'create'; id: string; terms: string[] }
  | { kind: 'edit'; id: string; expectedVersion: number; terms: string[] }
  | { kind: 'delete' | 'restore'; id: string; expectedVersion: number };

export class SearchSynonymDictionaryError extends Error {
  constructor(
    message: string,
    readonly code: 'BAD_USER_INPUT' | 'CONFLICT'
  ) {
    super(message);
  }
}

function normalizeTerms(input: string[]): string[] {
  if (input.length < 2 || input.length > 10) {
    throw new SearchSynonymDictionaryError('동의어는 그룹당 2~10개여야 합니다.', 'BAD_USER_INPUT');
  }
  const terms = input.map(term => term.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase());
  if (terms.some(term => !term || Array.from(term).length > 100)) {
    throw new SearchSynonymDictionaryError('동의어는 빈 표현 없이 각각 100자 이하여야 합니다.', 'BAD_USER_INPUT');
  }
  if (new Set(terms).size !== terms.length) {
    throw new SearchSynonymDictionaryError('같은 표현을 그룹에 두 번 넣을 수 없습니다.', 'BAD_USER_INPUT');
  }
  return terms;
}

function nextTerms(change: SearchSynonymChange, group: SearchSynonymGroup | undefined): string[] {
  switch (change.kind) {
    case 'create':
    case 'edit':
      if (group?.terms.length === 0) {
        throw new SearchSynonymDictionaryError('삭제한 그룹은 먼저 되돌려 주세요.', 'CONFLICT');
      }
      return normalizeTerms(change.terms);
    case 'delete':
      if (!group?.terms.length) {
        throw new SearchSynonymDictionaryError('이미 삭제한 그룹입니다.', 'CONFLICT');
      }
      return [];
    case 'restore':
      if (!group?.previousTerms) {
        throw new SearchSynonymDictionaryError('되돌릴 이전 그룹이 없습니다.', 'CONFLICT');
      }
      return group.previousTerms;
  }
}

export function changeSearchSynonymDictionary(
  dictionary: SearchSynonymDictionary,
  change: SearchSynonymChange
): SearchSynonymDictionary {
  const current = dictionary.groups.find(group => group.id === change.id);
  if (change.kind !== 'create' && current?.version !== change.expectedVersion) {
    throw new SearchSynonymDictionaryError('그룹이 변경됐습니다. 최신 버전을 확인해 주세요.', 'CONFLICT');
  }
  if (change.kind === 'create' && current) {
    throw new SearchSynonymDictionaryError('이미 있는 그룹입니다.', 'CONFLICT');
  }

  const terms = nextTerms(change, current);
  const previous = current?.terms;
  if (
    change.kind === 'edit' &&
    previous?.length === terms.length &&
    terms.every((term, index) => term === previous[index])
  ) {
    return dictionary;
  }
  const otherGroups = dictionary.groups.filter(group => group.id !== change.id);
  if (terms.length > 0 && otherGroups.filter(group => group.terms.length > 0).length >= MAX_GROUPS) {
    throw new SearchSynonymDictionaryError('사전에는 최대 200개 그룹을 저장할 수 있습니다.', 'BAD_USER_INPUT');
  }
  const usedTerms = new Set(otherGroups.flatMap(group => group.terms));
  if (terms.some(term => usedTerms.has(term))) {
    throw new SearchSynonymDictionaryError('이미 다른 그룹에서 쓰는 표현이 있습니다.', 'BAD_USER_INPUT');
  }

  const revision = dictionary.revision + 1;
  const group = { id: change.id, version: revision, terms, previousTerms: current?.terms ?? null };
  const groups = current
    ? dictionary.groups.map(existing => (existing.id === group.id ? group : existing))
    : [...dictionary.groups, group];
  const deleted = groups.filter(entry => entry.terms.length === 0);
  if (deleted.length > MAX_GROUPS) {
    const oldest = deleted.reduce((earlier, entry) => (entry.version < earlier.version ? entry : earlier), deleted[0]);
    return { revision, groups: groups.filter(entry => entry.id !== oldest.id) };
  }
  return { revision, groups };
}
