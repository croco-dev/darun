import { searchCandidateKey } from '@darun/products-domain/search-candidate';

export function repeatedSearchSql(from: string, through: string) {
  const end = new Date(through);
  end.setUTCDate(end.getUTCDate() + 1);
  return `SELECT concat('["${from}","${through}",', toJSONString(phrase), ',0,', toString(searches), ']') AS repeated
FROM (
  SELECT JSONExtractString(properties, 'query') AS phrase, count() AS searches
  FROM events
  WHERE event = 'search_performed' AND JSONExtractRaw(properties, 'resultCount') = '0'
    AND timestamp >= toDateTime('${from} 00:00:00', 'Asia/Seoul')
    AND timestamp < toDateTime('${end.toISOString().slice(0, 10)} 00:00:00', 'Asia/Seoul')
  GROUP BY phrase
  HAVING count() >= 2
) AS totals
ORDER BY searches DESC, phrase
LIMIT 10001`;
}

export type SearchGroup = { term: string; total: number; phrases: Map<string, number> };

function readRepeatedSearch(line: string, from: string, through: string, invalid: Error) {
  let row: unknown;
  try {
    row = JSON.parse(line);
  } catch {
    throw invalid;
  }
  if (!Array.isArray(row) || row.length !== 5) throw invalid;
  const [start, end, phrase, hits, count] = row as unknown[];
  if (start !== from || end !== through || typeof phrase !== 'string') throw invalid;
  if (hits !== 0) return null;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1) throw invalid;
  return count > 1 ? { phrase, count } : null;
}

export function aggregateSearches(input: string, from: string, through: string): SearchGroup[] {
  if (!input.trim()) return [];
  const rows = input.trim().split(/\r?\n/);
  if (rows.length > 10000) throw new Error('조회 기간을 줄여 10,000행 이하로 가져와 주세요.');
  const groups = new Map<string, SearchGroup>();
  for (const [index, line] of rows.entries()) {
    const invalid = new Error(`${index + 1}번째 행을 확인해 주세요. 선택한 기간의 repeated 열만 붙여 넣어 주세요.`);
    const row = readRepeatedSearch(line, from, through, invalid);
    if (!row) continue;
    const { phrase, count } = row;
    const term = searchCandidateKey(phrase);
    if (!term || phrase.length > 800) continue;
    const group = groups.get(term) ?? { term, total: 0, phrases: new Map<string, number>() };
    if (group.phrases.has(phrase))
      throw new Error(`${index + 1}번째 행의 검색어가 중복됩니다. 집계 한 벌만 넣어 주세요.`);
    group.total += count;
    if (!Number.isSafeInteger(group.total)) throw invalid;
    group.phrases.set(phrase, count);
    groups.set(term, group);
  }
  return [...groups.values()].sort((a, b) => b.total - a.total);
}
