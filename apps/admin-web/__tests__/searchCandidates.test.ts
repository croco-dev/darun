import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { aggregateSearches, repeatedSearchSql } from '../features/search-candidates/aggregate';

const from = '2026-12-01';
const through = '2026-12-07';

describe('결과가 없는 검색어 집계', () => {
  it('기간 양 끝의 정상 0건만 세고 단발 검색과 사용자 식별자를 반출하지 않는다', () => {
    using db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE events(event TEXT, timestamp TEXT, properties TEXT, distinct_id TEXT)');
    db.function('toDateTime', (date, zone) => {
      if (zone !== 'Asia/Seoul') throw new Error('시간대 불일치');
      return new Date(`${String(date).replace(' ', 'T')}+09:00`).toISOString();
    });
    db.function('toJSONString', value => JSON.stringify(value));
    db.function('toString', value => String(value));
    db.function(
      'JSONExtractRaw',
      (json, key) => JSON.stringify((JSON.parse(String(json)) as Record<string, unknown>)[String(key)]) ?? ''
    );
    db.function('JSONExtractString', (json, key) => (JSON.parse(String(json)) as Record<string, string>)[String(key)]);
    const insert = db.prepare("INSERT INTO events VALUES(?,?,?,'독자')");
    const add = (query: string, time: string, resultCount: unknown = 0, event = 'search_performed') =>
      insert.run(event, time, JSON.stringify({ query, resultCount }));
    const start = '2026-11-30T15:00:00.000Z';
    const last = '2026-12-07T14:59:59.999Z';
    add('팀 위키', start);
    add('팀 위키', last);
    add('한 번', start);
    add('한 번', '2026-11-30T14:59:59.999Z');
    add('한 번', '2026-12-07T15:00:00.000Z');
    add('한 번', last, 1);
    add('한 번', last, null);
    add('한 번', last, '0');
    add('한 번', last, 0, 'search_failed');
    expect(db.prepare(repeatedSearchSql(from, through)).all()).toEqual([
      { repeated: '["2026-12-01","2026-12-07","팀 위키",0,2]' },
    ]);
  });
  it('반복된 표기별 횟수를 합산하고 비어 있는 집계를 구분한다', () => {
    const input = [
      ['Team 위키', 0, 3],
      ['team위키', 0, 2],
      ['한 번', 0, 1],
      ['양수', 1, 8],
      ['실패', null, 7],
      ['메모', 0, 6],
    ]
      .map(row => JSON.stringify([from, through, ...row]))
      .join('\n');
    expect(aggregateSearches(input, from, through)).toEqual([
      { term: '메모', total: 6, phrases: new Map([['메모', 6]]) },
      {
        term: 'team위키',
        total: 5,
        phrases: new Map([
          ['Team 위키', 3],
          ['team위키', 2],
        ]),
      },
    ]);
    expect(aggregateSearches('', from, through)).toEqual([]);
  });
  it('중복 행, 다른 기간, 사용자 정보가 포함된 행을 부분 집계하지 않는다', () => {
    const valid = [from, through, '노트', 0, 3];
    for (const invalid of [
      valid,
      ['2026-11-30', through, '노트', 0, 2],
      [...valid, 'user'],
      [from, through, '위키', 0, -1],
    ]) {
      expect(() => aggregateSearches(`${JSON.stringify(valid)}\n${JSON.stringify(invalid)}`, from, through)).toThrow(
        /2번째/
      );
    }
  });
});
