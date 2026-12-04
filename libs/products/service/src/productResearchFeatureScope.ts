import type { ResearchAnchor } from '@darun/products-domain';

export type FeatureProductScope = NonNullable<ResearchAnchor['productScope']> | 'OTHER';
type AttributionPurpose = 'support' | 'comparison';

const koreanParticles = ['은', '는', '이', '가', '을', '를', '와', '과', '에서', '으로', '로', '에', '도', '의', '만'];
const contrastingAttribution = /\b(?:whereas|unlike|except|difference between|only product)\b|제외|달리/u;
const negativeAttribution = /\b(?:not|never|cannot|unavailable|(?:isn|aren|doesn|don|didn|can|won) t)\b|않|지원하지/u;
const comparisonClauseBoundary = /[,;:]|\b(?:and|but|while|although)\b|그리고|반면|하지만/iu;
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
  // 비교 근거에는 첫 절의 주어가 대상 제품인 부정 진술도 사용할 수 있다.
  const firstClause = purpose === 'comparison' ? productWords(excerpt.split(comparisonClauseBoundary, 1)[0]!) : '';
  const startsWithTarget = !competingNames.length && names.some(product => startsWithSubject(firstClause, product));
  const directlyAttributedDenial = startsWithTarget && negativeAttribution.test(firstClause);
  const comparisonNeedsReview =
    purpose === 'comparison' && !(startsWithTarget && (firstClause === excerptWords || directlyAttributedDenial));
  return (
    comparisonNeedsReview ||
    contrastingAttribution.test(excerptWords) ||
    (negativeAttribution.test(excerptWords) && !directlyAttributedDenial) ||
    /\p{Sentence_Terminal}\s+\S/u.test(excerpt) ||
    limitedToAnotherProduct ||
    !sharesAttribution(excerptWords, [...new Set(names)])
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
    if (!targetNames.size || !Array.isArray(rawNames) || !rawNames.length || rawNames.length > 5) {
      return missingTarget;
    }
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
