import { searchCandidateKey } from '@darun/products-domain/search-candidate';

export function dailySearchSql(from: string, through: string) {
  return `SELECT concat('[', toJSONString(day), ',', toJSONString(phrase), ',', hits, ',', toString(searches), ']') AS daily
FROM (
  SELECT toString(toDate(toTimeZone(timestamp, 'Asia/Seoul'))) AS day,
    JSONExtractString(properties, 'query') AS phrase,
    JSONExtractRaw(properties, 'resultCount') AS hits,
    count() AS searches
  FROM events
  WHERE event = 'search_performed' AND JSONExtractRaw(properties, 'resultCount') = '0'
    AND timestamp >= toDateTime('${from} 00:00:00', 'Asia/Seoul')
    AND timestamp < toDateTime('${through} 00:00:00', 'Asia/Seoul') + INTERVAL 1 DAY
  GROUP BY day, phrase, hits
)
ORDER BY day, phrase
LIMIT 10001`;
}

export type SearchGroup = { term: string; total: number; phrases: Map<string, number> };

export function aggregateSearches(input: string, from: string, through: string): SearchGroup[] {
  const rows = input.trim().split(/\r?\n/);
  if (rows.length > 10000) throw new Error('조회 기간을 줄여 10,000행 이하로 가져와 주세요.');
  const groups = new Map<string, SearchGroup>();
  const seen = new Set<string>();
  for (const [index, line] of rows.entries()) {
    const invalid = new Error(`${index + 1}번째 행을 확인해 주세요. daily 열의 값만 붙여 넣어 주세요.`);
    let row: unknown;
    try {
      row = JSON.parse(line);
    } catch {
      throw invalid;
    }
    if (!Array.isArray(row) || row.length !== 4) throw invalid;
    const [day, phrase, hits, count] = row as unknown[];
    if (
      typeof day !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day ||
      typeof phrase !== 'string'
    )
      throw invalid;
    if (day < from || day > through || hits !== 0) continue;
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1) throw invalid;
    const term = searchCandidateKey(phrase);
    if (!term) continue;
    const identity = day + phrase;
    if (seen.has(identity))
      throw new Error(`${index + 1}번째 행의 날짜와 검색어가 중복됩니다. 집계 한 벌만 넣어 주세요.`);
    seen.add(identity);
    const group = groups.get(term) ?? { term, total: 0, phrases: new Map<string, number>() };
    group.total += count;
    if (!Number.isSafeInteger(group.total)) throw invalid;
    group.phrases.set(phrase, (group.phrases.get(phrase) ?? 0) + count);
    groups.set(term, group);
  }
  return [...groups.values()].filter(group => group.total >= 2).sort((a, b) => b.total - a.total);
}
