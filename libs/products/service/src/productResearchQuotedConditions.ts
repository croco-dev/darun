const conditionPatterns = [
  /([\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*)\s+(?:plans?\b|tiers?\b|플랜|요금제)/giu,
  /([\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*)\s+(?:regions?\b|markets?\b|지역)/giu,
  /(?:\b(?:as of|effective)\s+(\d{4}(?:-\d{2}(?:-\d{2})?)?)\b|(\d{4}년(?:\s*\d{1,2}월(?:\s*\d{1,2}일)?)?)\s*기준)/giu,
];
const genericConditionLabels = new Set([
  'a',
  'all',
  'any',
  'current',
  'each',
  'eligible',
  'every',
  'other',
  'paid',
  'selected',
  'some',
  'the',
  'this',
  '각',
  '모든',
  '유료',
  '일부',
  '해당',
]);
const leadingCondition =
  /^(?:(?:on|for|under|with|in|as of|since|before|after|from|until|effective)\b|[\p{L}\p{N}-]+\s+(?:플랜|요금제|지역)(?:에서는|에서|은|는|에))/iu;

function singleQuotedCondition(excerpt: string, pattern: RegExp): string | undefined {
  const values = new Set(
    [...excerpt.matchAll(pattern)].map(match => (match[1] ?? match[2]!).normalize('NFKC').toLowerCase())
  );
  if (values.size !== 1) return undefined;
  const [value] = values;
  return value && !genericConditionLabels.has(value) ? value : undefined;
}

export function quotesHaveDistinctConditions(first: string, second: string): boolean {
  return conditionPatterns.some(pattern => {
    const firstValue = singleQuotedCondition(first, pattern);
    const secondValue = singleQuotedCondition(second, pattern);
    return firstValue !== undefined && secondValue !== undefined && firstValue !== secondValue;
  });
}

export function comparisonExcerptClaim(excerpt: string): string {
  const separator = excerpt.search(/[,;:]/u);
  if (separator < 0) return excerpt;
  const prefix = excerpt.slice(0, separator).trim();
  if (leadingCondition.test(prefix) && conditionPatterns.some(pattern => singleQuotedCondition(prefix, pattern))) {
    return excerpt.slice(separator + 1).trim();
  }
  return excerpt;
}
