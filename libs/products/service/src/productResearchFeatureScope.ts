import { isSameHostOrSubdomain, type ResearchAnchor } from '@darun/products-domain';
import { comparisonExcerptClaim } from './productResearchQuotedConditions';

export type FeatureProductScope = NonNullable<ResearchAnchor['productScope']> | 'OTHER';
type AttributionPurpose = 'support' | 'comparison';

const koreanParticles = ['은', '는', '이', '가', '을', '를', '와', '과', '에서', '으로', '로', '에', '도', '의', '만'];
const contrastingAttribution = /\b(?:whereas|unlike|except|difference between|only product)\b|제외|달리/u;
const negativeAttribution = /\b(?:not|never|cannot|unavailable|(?:isn|aren|doesn|don|didn|can|won) t)\b|않|지원하지/u;
const comparisonClauseBoundary = /[,;:]|\b(?:and|but|while|although)\b|그리고|반면|하지만/iu;
const comparisonContrast = /\b(?:but|while|although)\b|반면|하지만/u;
const productConnectives = [' and ', '와 ', '과 ', ' 및 '];
const exclusivePrefixes = ['only ', 'only in ', 'only for ', 'exclusive to ', 'exclusively in ', 'but ', 'without '];

function sharesAttribution(words: string, names: string[]): boolean {
  if (names.length < 2) return true;
  const [first, second] = names;
  return names.length === 2 && (sharesProductPair(words, first!, second!) || sharesProductPair(words, second!, first!));
}

function sharesProductPair(words: string, first: string, second: string): boolean {
  return (
    productConnectives.some(connective => {
      const pair = `${first}${connective}${second}`;
      return startsWithSubject(words, pair) || mentionsName(words, `both ${pair}`);
    }) || ['모두', '각각'].some(quantifier => containsName(words, `${first} ${second} ${quantifier}`))
  );
}

function startsWithSubject(words: string, subject: string): boolean {
  return (
    words.startsWith(`${subject} `) || koreanParticles.some(particle => words.startsWith(`${subject}${particle} `))
  );
}

function productWords(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim();
}

function containsName(words: string, name: string): boolean {
  return Boolean(name) && ` ${words} `.includes(` ${name} `);
}

function mentionsName(words: string, name: string): boolean {
  return (
    Boolean(name) &&
    (containsName(words, name) || koreanParticles.some(particle => containsName(words, `${name}${particle}`)))
  );
}

function productPath(url: URL): { name: string; explicit: boolean } {
  const segments = url.pathname.split('/').filter(Boolean);
  const productIndex = segments.findIndex(segment => /^products?$/i.test(segment));
  const explicit = productIndex >= 0;
  const segment = explicit ? segments[productIndex + 1] : segments.length === 1 ? segments[0] : undefined;
  try {
    return { name: segment ? productWords(decodeURIComponent(segment)) : '', explicit };
  } catch {
    return { name: '', explicit };
  }
}

function identifiesOtherProductPage(inputUrl: URL, inputName: string, sourceUrl: URL, citedName: string): boolean {
  if (!inputName || inputUrl.hostname !== sourceUrl.hostname || containsName(citedName, inputName)) return false;
  const sourceName = productPath(sourceUrl).name;
  return sourceName !== inputName && containsName(citedName, sourceName);
}

function classifyUnnamedQuote(
  purpose: AttributionPurpose,
  inputUrl: URL,
  targetNames: Set<string>,
  sourceUrl: string
): 'UNCONFIRMED' | undefined {
  if (purpose === 'support') return 'UNCONFIRMED';
  const citedUrl = new URL(sourceUrl);
  if (!isSameHostOrSubdomain(citedUrl.hostname, inputUrl.hostname)) return undefined;
  const path = productPath(citedUrl);
  return !path.explicit || targetNames.has(path.name) ? 'UNCONFIRMED' : undefined;
}

function inspectComparisonAttribution(excerpt: string, names: string[], competingNames: string[]) {
  const claim = comparisonExcerptClaim(excerpt);
  const claimWords = productWords(claim);
  const firstClause = productWords(claim.split(comparisonClauseBoundary, 1)[0]!);
  const startsWithTarget = !competingNames.length && names.some(product => startsWithSubject(firstClause, product));
  const sharedClaim = competingNames.length > 0 && !/[,;:]/u.test(claim) && sharesAttribution(claimWords, names);
  const denialWords = sharedClaim ? claimWords : firstClause;
  const directlyAttributedDenial = (startsWithTarget || sharedClaim) && negativeAttribution.test(denialWords);
  const attributed =
    !comparisonContrast.test(claimWords) &&
    (sharedClaim || (startsWithTarget && (firstClause === claimWords || directlyAttributedDenial)));
  return { attributed, directlyAttributedDenial };
}

function needsTargetAttributionReview(
  excerpt: string,
  excerptWords: string,
  names: string[],
  competingNames: string[],
  purpose: AttributionPurpose
): boolean {
  const limitedToAnotherProduct = competingNames.some(
    product =>
      exclusivePrefixes.some(prefix => mentionsName(excerptWords, `${prefix}${product}`)) ||
      [' 전용', '에서만', '만 지원'].some(suffix => containsName(excerptWords, `${product}${suffix}`))
  );
  const uniqueNames = [...new Set(names)];
  // 비교 근거에는 첫 진술의 주어가 대상 제품인 부정 진술도 사용할 수 있다.
  const comparison =
    purpose === 'comparison' ? inspectComparisonAttribution(excerpt, uniqueNames, competingNames) : null;
  return (
    comparison?.attributed === false ||
    contrastingAttribution.test(excerptWords) ||
    (negativeAttribution.test(excerptWords) && !comparison?.directlyAttributedDenial) ||
    /\p{Sentence_Terminal}\s+\S/u.test(excerpt) ||
    limitedToAnotherProduct ||
    !sharesAttribution(excerptWords, uniqueNames)
  );
}

export function createFeatureProductScope(inputUrl: URL, name: string, identitySources: string[]) {
  const displayName = productWords(name);
  const { name: pathName, explicit } = productPath(inputUrl);
  const hostLabels = inputUrl.hostname.split('.').slice(0, -1);
  const targetNames = new Set([displayName]);
  if (containsName(displayName, pathName)) targetNames.add(pathName);
  const firstHostLabel = productWords(hostLabels[0] ?? '');
  if (!pathName && hostLabels.length > 1 && firstHostLabel !== 'www' && containsName(displayName, firstHostLabel)) {
    targetNames.add(firstHostLabel);
  }
  if (displayName === pathName && pathName) {
    for (const label of hostLabels.filter(label => label !== 'www')) {
      targetNames.add(`${productWords(label)} ${pathName}`);
    }
  }

  const identityUrls = identitySources.map(url => new URL(url));
  if (
    (explicit && pathName && !targetNames.has(pathName)) ||
    identityUrls.some(url => identifiesOtherProductPage(inputUrl, pathName, url, displayName))
  ) {
    targetNames.clear();
  }

  return (
    rawNames: unknown,
    excerpt: string,
    sourceUrl: string,
    purpose: AttributionPurpose = 'support'
  ): FeatureProductScope | undefined => {
    const missingTarget = purpose === 'comparison' ? undefined : 'UNCONFIRMED';
    if (!targetNames.size || !Array.isArray(rawNames) || rawNames.length > 5) {
      return missingTarget;
    }
    if (rawNames.length === 0) return classifyUnnamedQuote(purpose, inputUrl, targetNames, sourceUrl);
    const excerptWords = productWords(excerpt);
    const mentioned = (product: string) => mentionsName(excerptWords, product);
    const names = rawNames.map(value => (typeof value === 'string' && value.length <= 100 ? productWords(value) : ''));
    if (names.some(product => !product || !mentioned(product))) return missingTarget;
    const citedUrl = new URL(sourceUrl);
    if (names.some(product => targetNames.has(product))) {
      const citedPathName = productPath(citedUrl).name;
      if (identifiesOtherProductPage(inputUrl, pathName, citedUrl, citedPathName) && mentioned(citedPathName)) {
        // A sibling product's page can mention integrations. Keep the quote available for review.
        return missingTarget;
      }
      const competingNames = names.filter(product => !targetNames.has(product));
      if (!needsTargetAttributionReview(excerpt, excerptWords, names, competingNames, purpose)) return 'TARGET';
      return competingNames.length ? missingTarget : 'UNCONFIRMED';
    }
    if ([...targetNames].some(mentioned)) return missingTarget;
    return names.some(product => identifiesOtherProductPage(inputUrl, pathName, citedUrl, product))
      ? 'OTHER'
      : missingTarget;
  };
}
