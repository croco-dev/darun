const planWord = String.raw`(?!(?:on|for|in|with|under|the|a|our|its|their|your|at|by|of|and|or|to)\b)[\p{L}\p{N}-]+`;
export const namedResearchPlanLabel = String.raw`${planWord}(?:\s+${planWord}){0,3}?`;
const englishPlan = new RegExp(
  String.raw`\b(?:(?:on|under|in|with)\s+(?:(?:the|our|its|their|your|a)\s+)?|for\s+(?:the|our|its|their|your|a)\s+)(${namedResearchPlanLabel})\s+(?:plans?|tiers?)\b(?=$|[.,;:!?)]|\s+(?:only|on|in|for|at|before|after|from|until|to|and|or)\b)`,
  'giu'
);
const koreanPlan =
  /([A-Z][A-Za-z0-9-]*(?:\s+[A-Z][A-Za-z0-9-]*){0,3}|[\p{Script=Hangul}\d-]+)\s+(?:플랜|요금제)(?:에서는|에서만|에서|에|의)?/giu;
const quotedDate =
  /(?:\b(?:as of|effective|during|throughout|in)\s+(\d{4}(?:-\d{2}(?:-\d{2})?)?)\b|(\d{4}년(?:\s*\d{1,2}월(?:\s*\d{1,2}일)?)?)\s*기준)/giu;
const effectiveDate = /\beffective\s+\d{4}\b/iu;
const leadingCondition =
  /^(?:(?:on|under|within|in|across|with|for|as of|effective|during|throughout)\b|[\p{L}\p{N}-]+(?:\s+[A-Z][A-Za-z0-9-]+)*\s+(?:플랜|요금제|지역)(?:에서는|에서|의|에)|[\p{Script=Hangul}]+에서|\d{4}년)/iu;
const genericPlans = new Set([
  'all',
  'any',
  'current',
  'eligible',
  'paid',
  'selected',
  'some',
  '유료',
  '해당',
  '모든',
  '일부',
]);
const regions = [
  { label: 'European Union', aliases: ['European Union', 'EU', '유럽연합'] },
  { label: 'France', aliases: ['France', '프랑스'], parent: 'European Union' },
  { label: 'Germany', aliases: ['Germany', '독일'], parent: 'European Union' },
  { label: 'North America', aliases: ['North America', '북미'] },
  { label: 'South America', aliases: ['South America', '남미'] },
  { label: 'United States', aliases: ['United States', 'US', 'USA', '미국'], parent: 'North America' },
  { label: 'Canada', aliases: ['Canada', '캐나다'], parent: 'North America' },
  { label: 'United Kingdom', aliases: ['United Kingdom', 'UK', '영국'] },
  { label: 'South Korea', aliases: ['South Korea', 'Korea', '한국', '대한민국'] },
  { label: 'Japan', aliases: ['Japan', '일본'] },
  { label: 'Oceania', aliases: ['Oceania', '오세아니아'] },
  { label: 'Australia', aliases: ['Australia', '호주'], parent: 'Oceania' },
  { label: 'New Zealand', aliases: ['New Zealand', '뉴질랜드'], parent: 'Oceania' },
];
const regionByName = new Map(
  regions.flatMap(region => region.aliases.map(name => [name.toLowerCase(), region] as const))
);
const regionNames = regions.flatMap(region => region.aliases).join('|');
const quotedRegion = new RegExp(
  String.raw`(?:\b(?:in|within|across)\s+(?:the\s+)?(${regionNames})(?=$|[.,;:!?)]|\s+(?:region|market|on|from|only|and|or)\b)|(?<![\p{L}\p{N}])(${regionNames})(?:\s*(?:지역(?:에서는|에서만|에서|의|에)?|에서(?:는|만)?)|\s+(?:users?|customers?|residents?))(?=$|[\s.,;:!?)]))`,
  'giu'
);
export const researchApplicationPlatforms = 'desktop app|mobile app|ios app|android app|web app';
const quotedPlatform = new RegExp(String.raw`\b(?:on|in|for)\s+(?:the\s+)?(${researchApplicationPlatforms})\b`, 'giu');
const scopePatterns = [englishPlan, koreanPlan, quotedRegion, quotedDate, quotedPlatform];
const exclusiveScope = /\b(?:only|exclusively|exclusive to)\b|에서만|전용/iu;
const otherPlaceOrDevice = /\b(?:in|within|across|on)\s+(?:the\s+)?\p{Lu}[\p{L}\p{N}-]*/u;
const otherPlatform = /\b(?:on|in|for)\s+(?:macOS|Windows|Linux|iOS|Android)\b/iu;
const relativeDate = /\b(?:19|20)\d{2}\b/u;
const audience = /\b(?:for|by)\s+(?:[\w-]+\s+){0,3}(?:admins?|administrators?|guests?|customers?|users?|accounts?)\b/iu;
const otherKoreanScope =
  /[\p{Script=Hangul}]{2,}에서(?:는|만)?(?=$|[\s.,;:!?)])|\d{4}년(?:\s*\d{1,2}월(?:\s*\d{1,2}일)?)?\s*(?:이전|이후|전|후)/u;
const unverifiedScopePatterns = [otherPlaceOrDevice, otherPlatform, relativeDate, audience, otherKoreanScope];
const unverifiedFeatureTail =
  /\b(?:for(?!\s+free(?: of charge)?\s*[.!?]?$)|with|without|when|if|unless|before|after|during|until|since|while|within|between|where|except|on|in|under|among|per)\b|경우|때만|(?:고객|회원|사용자)만|체험\s*기간|동안/u;

function normalizedLabel(label: string): string {
  return label.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function researchRegionIncludes(region: string, place: string): boolean {
  const parent = regionByName.get(normalizedLabel(region))?.label;
  const child = regionByName.get(normalizedLabel(place));
  return region === place || (parent !== undefined && (parent === child?.label || parent === child?.parent));
}

export function quotedKoreanScope(excerpt: string) {
  return {
    plans: Array.from(excerpt.matchAll(koreanPlan), match => normalizedLabel(match[1]!)).filter(
      name => !genericPlans.has(name)
    ),
    regions: Array.from(excerpt.matchAll(quotedRegion)).flatMap(match => {
      const label = match[2];
      if (!label || !/\p{Script=Hangul}/u.test(label)) return [];
      const region = regionByName.get(normalizedLabel(label));
      return region ? [normalizedLabel(region.label)] : [];
    }),
  };
}

function oneValue<T>(values: T[]): T | undefined {
  const unique = new Set(values);
  if (unique.size === 1) return unique.values().next().value;
}

function planName(excerpt: string): string | undefined {
  const all = [...excerpt.matchAll(englishPlan), ...excerpt.matchAll(koreanPlan)];
  if (all.some(match => /(?:[/／]|또는|혹은|및)\s*$/u.test(excerpt.slice(0, match.index)))) return undefined;
  const name = oneValue(all.map(match => normalizedLabel(match[1]!)));
  return name && !genericPlans.has(name) && !/\b(?:and|or)\b|및|또는/u.test(name) ? name : undefined;
}

function regionName(excerpt: string) {
  return oneValue(
    [...excerpt.matchAll(quotedRegion)].map(match => regionByName.get(normalizedLabel(match[1] ?? match[2]!)))
  );
}

function dateValue(date: string): string {
  const [year, month, day] = date.match(/\d+/g)!;
  return [year, month?.padStart(2, '0'), day?.padStart(2, '0')].filter(Boolean).join('-');
}

function conditionDate(excerpt: string): string | undefined {
  return oneValue([...excerpt.matchAll(quotedDate)].map(match => dateValue(match[1] ?? match[2]!)));
}

function platformName(excerpt: string): string | undefined {
  return oneValue([...excerpt.matchAll(quotedPlatform)].map(match => normalizedLabel(match[1]!)));
}

function includesCompoundScope(excerpt: string): boolean {
  const indices = scopePatterns.flatMap(pattern => [...excerpt.matchAll(pattern)].map(match => match.index));
  if (indices.length === 0) return false;
  const start = Math.min(...indices);
  const scope = excerpt.slice(start);
  return /\b(?:and|or|through|until|to)\b|[/／]|또는|혹은|부터|까지|\b\d{4}\s*[–-]\s*\d{4}\b/iu.test(scope);
}

function hasUnverifiedScope(excerpt: string): boolean {
  if (exclusiveScope.test(excerpt) || includesCompoundScope(excerpt)) return true;
  if ((excerpt.search(englishPlan) >= 0 || excerpt.search(koreanPlan) >= 0) && !planName(excerpt)) return true;
  const remainder = withoutQuotedConditions(excerpt);
  return unverifiedScopePatterns.some(pattern => pattern.test(remainder));
}

export function featureTailHasUnverifiedConditions(after: string): boolean {
  return unverifiedFeatureTail.test(after);
}

export function withoutQuotedConditions(excerpt: string): string {
  return scopePatterns.reduce((text, pattern) => text.replace(pattern, ' '), excerpt).replace(/\s+/g, ' ');
}

function haveDistinctSnapshots(first: string, second: string): boolean {
  if (effectiveDate.test(first) || effectiveDate.test(second)) return false;
  const firstDate = conditionDate(first);
  const secondDate = conditionDate(second);
  return Boolean(firstDate && secondDate && !firstDate.startsWith(secondDate) && !secondDate.startsWith(firstDate));
}

export function quotesHaveDistinctConditions(first: string, second: string): boolean {
  if (hasUnverifiedScope(first) || hasUnverifiedScope(second)) return false;

  const firstPlan = planName(first);
  const secondPlan = planName(second);
  if (firstPlan && secondPlan && firstPlan !== secondPlan) return true;

  const firstRegion = regionName(first);
  const secondRegion = regionName(second);
  if (
    firstRegion &&
    secondRegion &&
    !researchRegionIncludes(firstRegion.label, secondRegion.label) &&
    !researchRegionIncludes(secondRegion.label, firstRegion.label)
  ) {
    return true;
  }

  if (haveDistinctSnapshots(first, second)) return true;

  const platforms = new Set([platformName(first), platformName(second)]);
  return (
    (platforms.has('desktop app') && platforms.has('mobile app')) ||
    (platforms.has('ios app') && platforms.has('android app'))
  );
}

export function quotesHaveSharedConditions(first: string, second: string): boolean {
  return (
    !hasUnverifiedScope(first) &&
    !hasUnverifiedScope(second) &&
    planName(first) === planName(second) &&
    regionName(first)?.label === regionName(second)?.label &&
    conditionDate(first) === conditionDate(second) &&
    platformName(first) === platformName(second)
  );
}

export function comparisonExcerptClaim(excerpt: string): string {
  const separator = excerpt.search(/[,;:]/u);
  if (separator < 0) return excerpt;
  const prefix = excerpt.slice(0, separator).trim();
  if (
    leadingCondition.test(prefix) &&
    (planName(prefix) || regionName(prefix) || conditionDate(prefix) || platformName(prefix))
  ) {
    return excerpt.slice(separator + 1).trim();
  }
  return excerpt;
}

export function productClaimWithQuotedConditions(excerpt: string): string {
  const claim = comparisonExcerptClaim(excerpt);
  const introduction = excerpt.slice(0, excerpt.length - claim.length);
  const [firstClaim] = claim.split(/[,;:]|\b(?:but|while|although|whereas|who|whose|which)\b|반면|하지만/iu, 1);
  return `${introduction}${firstClaim}`.trim();
}
