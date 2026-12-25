import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import {
  activeSearchSynonymSnapshot,
  changeSearchSynonymDictionary,
  type SearchSynonymDictionary,
} from '../services/SearchSynonymDictionary';
import { SearchProduct } from '../usecases/SearchProduct';

const dictionary: SearchSynonymDictionary = {
  revision: 2,
  groups: [
    { id: 'mouse', version: 1, terms: ['mouse', '포인팅 디바이스'], previousTerms: null },
    { id: 'monitor', version: 2, terms: ['모니터', 'monitor'], previousTerms: ['모니터', 'display'] },
  ],
};

describe('search synonym dictionary', () => {
  it('checks duplicate normalized phrases, including overlaps with another group', () => {
    expect(() =>
      changeSearchSynonymDictionary(dictionary, {
        kind: 'create',
        id: 'new',
        terms: ['Pointer', '  POINTER '],
      })
    ).toThrow('같은 표현');
    expect(() =>
      changeSearchSynonymDictionary(dictionary, {
        kind: 'edit',
        id: 'monitor',
        expectedVersion: 2,
        terms: ['Monitor', ' 포인팅 \t 디바이스 '],
      })
    ).toThrow('다른 그룹');
  });

  it('stores decomposed Hangul in the form that search queries use', () => {
    const { groups } = changeSearchSynonymDictionary(dictionary, {
      kind: 'create',
      id: 'figma',
      terms: ['피그마'.normalize('NFD'), 'figma'],
    });
    expect(groups.slice(-1)[0]?.terms).toEqual(['피그마', 'figma']);
    expect(() =>
      changeSearchSynonymDictionary(dictionary, {
        kind: 'create',
        id: 'figma',
        terms: ['피그마', '피그마'.normalize('NFD')],
      })
    ).toThrow('같은 표현');
  });

  it('rejects stale writes and restores previous terms as a new, reversible revision', () => {
    expect(() =>
      changeSearchSynonymDictionary(dictionary, {
        kind: 'edit',
        id: 'monitor',
        expectedVersion: 1,
        terms: ['monitor', 'screen'],
      })
    ).toThrow('그룹이 변경');
    const deleted = changeSearchSynonymDictionary(dictionary, { kind: 'delete', id: 'mouse', expectedVersion: 1 });
    expect(deleted.groups[0]).toEqual({
      id: 'mouse',
      version: 3,
      terms: [],
      previousTerms: ['mouse', '포인팅 디바이스'],
    });
    expect(changeSearchSynonymDictionary(deleted, { kind: 'restore', id: 'mouse', expectedVersion: 3 })).toEqual({
      revision: 4,
      groups: [{ ...dictionary.groups[0], version: 4, previousTerms: [] }, dictionary.groups[1]],
    });
  });

  it('rejects oversized groups and does not create an active group above the 200-group limit', () => {
    const full = {
      revision: 1,
      groups: Array.from({ length: 200 }, (_, index) => ({
        id: String(index),
        version: 1,
        terms: [`한글${index}`, `alias-${index}`],
        previousTerms: null,
      })),
    };
    expect(() => changeSearchSynonymDictionary(full, { kind: 'create', id: 'new', terms: ['one', 'two'] })).toThrow(
      '200개'
    );
    expect(() =>
      changeSearchSynonymDictionary(full, {
        kind: 'edit',
        id: '0',
        expectedVersion: 1,
        terms: Array.from({ length: 11 }, (_, index) => String(index)),
      })
    ).toThrow('2~10개');
    expect(
      changeSearchSynonymDictionary(full, {
        kind: 'edit',
        id: '0',
        expectedVersion: 1,
        terms: ['new term', '새 표현'],
      }).groups
    ).toHaveLength(200);
  });

  it('leaves the previous terms and revision alone when an edit normalizes to the saved terms', () => {
    const unchanged = changeSearchSynonymDictionary(dictionary, {
      kind: 'edit',
      id: 'monitor',
      expectedVersion: 2,
      terms: [' 모니터 ', 'MONITOR'],
    });
    expect(unchanged).toEqual(dictionary);
    expect(
      changeSearchSynonymDictionary(unchanged, { kind: 'restore', id: 'monitor', expectedVersion: 2 }).groups[1].terms
    ).toEqual(['모니터', 'display']);
  });

  it('keeps the 200 most recently deleted groups available independently of active capacity', () => {
    const old = Array.from({ length: 200 }, (_, index) => ({
      id: `deleted-${index}`,
      version: index + 3,
      terms: [],
      previousTerms: [`alias-${index}`, `word-${index}`],
    }));
    const crowded = { revision: 202, groups: [...dictionary.groups, ...old] };
    const deleted = changeSearchSynonymDictionary(crowded, { kind: 'delete', id: 'mouse', expectedVersion: 1 });
    expect(deleted.groups.filter(group => !group.terms.length)).toHaveLength(200);
    expect(deleted.groups.some(group => group.id === 'deleted-0')).toBe(false);
    expect(deleted.groups.find(group => group.id === 'mouse')?.previousTerms).toEqual(['mouse', '포인팅 디바이스']);
    expect(activeSearchSynonymSnapshot(deleted)).toEqual({ revision: 203, terms: [['모니터', 'monitor']] });
  });

  it('reads the latest saved snapshot once per search and propagates dictionary outages', async () => {
    const next = changeSearchSynonymDictionary(dictionary, {
      kind: 'edit',
      id: 'monitor',
      expectedVersion: 2,
      terms: [' 모니터 ', ' Display ', 'video display'],
    });
    const read = vi
      .fn()
      .mockResolvedValueOnce(activeSearchSynonymSnapshot(dictionary))
      .mockResolvedValue({
        ...activeSearchSynonymSnapshot(next),
        terms: [...activeSearchSynonymSnapshot(next).terms, ['video', '동영상']],
      });
    const searchProduct = vi.fn().mockResolvedValue([]);
    const search = new SearchProduct(
      { searchProduct, index: vi.fn() },
      { findByTargetIds: vi.fn() },
      { readActive: read }
    );

    await search.execute({ query: '모니터' });
    await search.execute({ query: '모니터' });
    await search.execute({ query: 'video DISPLAY' });

    expect(read).toHaveBeenCalledTimes(3);
    expect(searchProduct.mock.calls.map(([query]) => query)).toEqual([
      '모니터 monitor',
      '모니터 display video display',
      'video display 모니터 display',
    ]);
    read.mockRejectedValueOnce(new Error('postgres disconnected'));
    await expect(search.execute({ query: '모니터' })).rejects.toThrow('postgres disconnected');
    expect(searchProduct).toHaveBeenCalledTimes(3);
  });
});
