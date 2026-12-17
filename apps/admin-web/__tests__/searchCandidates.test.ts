import { describe, expect, it } from 'vitest';
import { aggregateSearches } from '../features/search-candidates/aggregate';

const aggregate = (...rows: unknown[][]) =>
  aggregateSearches(rows.map(row => JSON.stringify(row)).join('\n'), '2026-12-01', '2026-12-07');

describe('결과가 없는 검색어 집계', () => {
  it('양 끝 날짜를 포함해 표기별 횟수를 합산하고 정상 0건이 두 번 이상인 항목만 보여 준다', () => {
    const rows = [
      ['2026-11-30', '제외', 0, 5],
      ['2026-12-08', '제외', 0, 4],
      ['2026-12-01', 'Team 위키', 0, 1],
      ['2026-12-07', 'team위키', 0, 1],
      ['2026-12-05', 'Team 위키', 0, 1],
      ['2026-12-01', '한 번', 0, 1],
      ['2026-12-02', '한 번', 1, 7],
      ['2026-12-03', '한 번', null, 8],
      ['2026-12-04', '한 번', '0', 9],
      ['2026-12-06', '메모', 0, 5],
      ['2026-12-06', '   ', 0, 3],
    ];
    const expected = [
      { term: '메모', total: 5, phrases: new Map([['메모', 5]]) },
      {
        term: 'team위키',
        total: 3,
        phrases: new Map([
          ['Team 위키', 2],
          ['team위키', 1],
        ]),
      },
    ];
    expect(aggregate(...rows)).toEqual(expected);
  });
  it('중복 행, 잘못된 날짜, 사용자 정보가 포함된 행을 부분 집계하지 않는다', () => {
    const valid = ['2026-12-02', '노트', 0, 3];
    for (const invalid of [valid, ['2026-02-30', '노트', 0, 1], [...valid, 'user'], ['2026-12-03', '노트', 0, -1]]) {
      expect(() => aggregate(valid, invalid)).toThrow(/2번째/);
    }
  });
});
