/// <reference lib="es2022.intl" />

import {
  canonicalResearchRegion,
  koreanResearchRegionPattern,
  quotedResearchRegionLabels,
  researchRegionsOverlap,
} from './productResearchGeography';

const billingQualifier =
  /\s*(?:\/\s*|(?:per|a|each|every)\s+)(hour|day|week|month|quarter|year|user|seat|account|workspace|export|project|organi[sz]ation)s?\b/giu;
const currencyCodes = Intl.supportedValuesOf('currency').join('|');
export const researchMonetaryPrefix = String.raw`(?:\p{Sc}|\b(?:${currencyCodes})\b)\s*\d`;
const unknownBillingBasis =
  /^(?:\s*\/\s*|\s+(?:per|each|every)\s+)((?:(?!(?:on|in|for|with|under|and|or|but)\b)[\p{L}\d-]+(?:[ \t]+|\b)){1,5})/iu;
const koreanBillingCadence = {
  시간: 'hour',
  일: 'day',
  주: 'week',
  월: 'month',
  분기: 'quarter',
  연: 'year',
  년: 'year',
} as const;
const leadingKoreanBillingCadence = /(?:^|[^\p{L}\p{N}])(?:매\s*)?(시간|일|주|월|분기|연|년)(?:당|간|마다)?\s*$/u;

export function quotedPriceTerms(text: string): string[] {
  const amount = /\d+(?:,\d{3})*(?:\.\d+)?/u.source;
  const monetaryAmount = new RegExp(
    String.raw`(?:(\p{Sc}|\b(?:${currencyCodes})\b)\s*(${amount})|(\b${amount})\s*(\p{Sc}|\b(?:${currencyCodes})\b|원))((?:${billingQualifier.source})*)`,
    'giu'
  );
  const cadence = /\b(hourly|daily|weekly|monthly|quarterly|annually|yearly)\b/iu.exec(text)?.[1]?.toLowerCase();
  const intervals = {
    hourly: 'hour',
    daily: 'day',
    weekly: 'week',
    monthly: 'month',
    quarterly: 'quarter',
    annually: 'year',
    yearly: 'year',
  };
  return Array.from(text.matchAll(monetaryAmount), match => {
    const [, prefix, leadingAmount, trailingAmount, suffix, qualifiers] = match;
    const [integer, fraction = ''] = (leadingAmount ?? trailingAmount)!.replace(/,/gu, '').split('.');
    const decimals = fraction.replace(/0+$/u, '');
    const value = integer!.replace(/^0+(?=\d)/u, '') + (decimals ? '.' + decimals : '');
    const scope = Array.from(qualifiers!.matchAll(billingQualifier), match =>
      match[1]!.toLowerCase().replace(/^organisation$/u, 'organization')
    );
    const basis = unknownBillingBasis.exec(text.slice(match.index + match[0].length))?.[1];
    if (basis) scope.push(basis.trim().toLowerCase().replace(/\s+/gu, ' '));
    const koreanCadence = leadingKoreanBillingCadence.exec(text.slice(0, match.index))?.[1];
    if (koreanCadence) scope.push(koreanBillingCadence[koreanCadence as keyof typeof koreanBillingCadence]);
    if (cadence) scope.push(intervals[cadence as keyof typeof intervals]);
    const before = text.slice(0, match.index);
    const after = text.slice(match.index + match[0].length);
    if (/\b(?:up to|at most|no more than|maximum(?: of)?)\s*$/iu.test(before) || /^\s*(?:or less\b|이하)/iu.test(after))
      scope.push('upper bound');
    if (/\b(?:at least|from|starting at|minimum(?: of)?)\s*$/iu.test(before) || /^\s*(?:or more\b|이상)/iu.test(after))
      scope.push('lower bound');
    if (/\b(?:about|around|approximately)\s*$/iu.test(before) || /약\s*$/u.test(before)) scope.push('estimate');
    return [(prefix ?? suffix)!.toUpperCase() + value, ...new Set(scope.sort((a, b) => a.localeCompare(b, 'en')))].join(
      ' '
    );
  });
}

const paidPriceWording =
  /\b(?:costs?|charges?|priced at|price (?:is|of)|fees?)\b|\b(?:is|was|starts? at)\s+(?=(?:\p{Sc}|\d|[a-z]{3}\s+\d))|요금|가격|비용/iu;
export const explicitPaidResearchCondition =
  /\b(?:(?:is|are|was|were) paid|requires? (?:an? )?(?:payment|additional fee)|(?:charges?|costs?) extra)\b|유료|비용을 부과|별도(?:의|로)?\s*결제/iu;
export function hasResearchPriceCondition(text: string): boolean {
  return (
    /\b(?:(?:is|are|was|were) free(?! text\b)|no (?:(?:additional|extra) )?(?:charge|fee|cost)|(?:is|are) paid)\b|무료|무상|유료/iu.test(
      text
    ) ||
    explicitPaidResearchCondition.test(text) ||
    (paidPriceWording.test(text) && quotedPriceTerms(text).length > 0)
  );
}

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
const genericPlans = new Set(['current', 'eligible', 'paid', 'selected', 'some', '유료', '해당', '일부']);
const regionNames = quotedResearchRegionLabels.join('|');
const quotedRegion = new RegExp(
  String.raw`(?:\b(?:in|within|across)\s+(?:the\s+)?(${regionNames})(?=$|[.,;:!?)]|\s+(?:region|market|on|from|only|and|or)\b)|(?<![\p{L}\p{N}])(${regionNames})(?:\s*(?:지역(?:에서는|에서만|에서|의|에)?|에서(?:는|만)?)|\s+(?:users?|customers?|residents?))(?=$|[\s.,;:!?)]))`,
  'giu'
);
export const researchApplicationPlatforms = 'desktop app|mobile app|ios app|android app|web app';
export const researchFileFormats =
  'csv|tsv|pdf|xlsx?|docx|jsonl?|ndjson|xml|yaml|parquet|avro|orc|ods|png|jpe?g|svg|zip';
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

export function quotedKoreanScope(excerpt: string) {
  return {
    plans: Array.from(excerpt.matchAll(koreanPlan), match => normalizedLabel(match[1]!)).filter(
      name => !genericPlans.has(name)
    ),
    regions: Array.from(excerpt.matchAll(quotedRegion)).flatMap(match => {
      const label = match[2];
      if (!label || !/\p{Script=Hangul}/u.test(label)) return [];
      const region = canonicalResearchRegion(label);
      return region ? [region] : [];
    }),
  };
}

const englishPlanName = String.raw`[A-Z][\w+-]*`;
const restrictedPlans = [
  new RegExp(
    String.raw`\b(?:[Oo]n|[Ww]ith|[Uu]nder|[Ii]n|[Ff]or|[Rr]equires?)\s+(?:(?:an?|the|our|its|their)\s+)?${englishPlanName}(?:(?:\s*,\s*(?:(?:and|or)\s+)?|\s+(?:and|or|&)\s+|\s*/\s*|\s+)${englishPlanName})*\s+(?:[Pp]lans?|[Tt]iers?|[Ss]ubscriptions?)\b`,
    'u'
  ),
  /\bon\s+(?:our|its|their)\s+[\w-]+(?:\s+(?:and|or)\s+[\w-]+)?\s+(?:plans?|tiers?|subscriptions?)\b/iu,
  /\b(?:available|included|offered)\s+(?:on|with|in|for)\s+[^.!?]{1,60}?\b(?:plans?|tiers?|subscriptions?)\b/iu,
  /\b(?:plans?|tiers?)\s+(?:and|or)\s+(?:above|higher|up)\b/iu,
  /(?:플랜|요금제|등급)\s*(?:이상|부터|(?:이용자|가입자|구독자|고객|회원)(?:들)?(?:에게|만|은|는|이|가)|에\s*한해|만(?!\p{L}))/u,
];
const restrictedMembers = [
  /(?:회원|구독자|가입자)(?:들)?(?:에게만|만|에\s*한해)\s+(?:[^.!?]{0,40}?(?:제공|지원|사용할|이용할|누릴)|(?:\p{L}+(?:을|를)\s+)?쓸\s*수)/u,
  /(?:회원|구독자|가입자|멤버십)\s*전용/u,
  /\b(?:only|exclusively)\s+(?:(?:available|offered)\s+)?(?:to|for)\s+(?:[\w-]+\s+){0,2}?(?:members|subscribers)\b/iu,
  /\b(?:available|offered)\s+(?:to|for)\s+(?:[\w-]+\s+){0,2}?(?:members|subscribers)\s+only\b/iu,
];
const restrictedPlatform =
  /(?<!\p{L})(?:안드로이드|아이폰|아이패드|맥|맥북|윈도우|리눅스|크롬|태블릿|스마트폰|휴대폰|PC|iPhone|iPad|Mac|Linux|Chrome)(?:\s*(?:앱|버전|브라우저))?\s*(?:에서만|에만|전용)/iu;
const restrictedKoreanRegion = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:${koreanResearchRegionPattern}|국내|해외)\s*(?:지역\s*)?(?:에서만|에만|전용|한정|(?:사용자|이용자|고객|회원|거주자)(?:들)?(?:에게만|만(?!\p{L})))`,
  'u'
);

function limitsToQuotedRegion(excerpt: string): boolean {
  const text = excerpt.replace(/\bU\.S\.(?:A\.)?/gu, 'US').replace(/\bU\.K\./gu, 'UK');
  return Array.from(text.matchAll(quotedRegion)).some(
    match =>
      /(?<!\bthe )\b(?:only|exclusively)\b[^.,;!?]{0,60}$/iu.test(text.slice(0, match.index)) ||
      /^\s*(?:(?:region|market)\s+)?only\b/iu.test(text.slice(match.index + match[0].length))
  );
}

export function limitsFeatureUse(excerpt: string): boolean {
  return (
    [...restrictedPlans, ...restrictedMembers, restrictedPlatform, restrictedKoreanRegion].some(pattern =>
      pattern.test(excerpt)
    ) || limitsToQuotedRegion(excerpt)
  );
}

function oneValue<T>(values: T[]): T | undefined {
  const unique = new Set(values);
  if (unique.size === 1) return unique.values().next().value;
}

export function isUniversalResearchPlanLabel(label: string): boolean {
  const name = normalizedLabel(label);
  return /^(?:(?:all|any|every)(?: (?:supported|available))?|모든|전체)$/u.test(name);
}

function planName(excerpt: string): string | undefined {
  const all = [...excerpt.matchAll(englishPlan), ...excerpt.matchAll(koreanPlan)];
  if (all.some(match => /(?:[/／]|또는|혹은|및)\s*$/u.test(excerpt.slice(0, match.index)))) return undefined;
  const name = oneValue(all.map(match => normalizedLabel(match[1]!)));
  return name && !genericPlans.has(name) && !isUniversalResearchPlanLabel(name) && !/\b(?:and|or)\b|및|또는/u.test(name)
    ? name
    : undefined;
}

function regionName(excerpt: string) {
  return oneValue([...excerpt.matchAll(quotedRegion)].map(match => canonicalResearchRegion(match[1] ?? match[2]!)));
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
  if (firstRegion && secondRegion && !researchRegionsOverlap(firstRegion, secondRegion)) {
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
    regionName(first) === regionName(second) &&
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
