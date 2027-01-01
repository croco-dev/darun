import { isSameHostOrSubdomain, storeAppId, type ResearchAnchor } from '@darun/products-domain';
import { comparisonExcerptClaim } from './productResearchQuotedConditions';
import { itemProgress, trackedItem } from './researchCapabilityWording';

export type FeatureProductScope = NonNullable<ResearchAnchor['productScope']> | 'OTHER';
type AttributionPurpose = 'support' | 'comparison';

const comparisonSubjectParticles = ['은', '는', '이', '가', '에서는', '에서도', '에서만'];
const koreanParticles = [
  ...comparisonSubjectParticles,
  ...['을', '를', '와', '과', '에서', '으로', '로', '에', '도', '의', '만'],
  ...['으로는', '으로도', '로는', '로도', '에는', '에도'],
];
const contrastingAttribution =
  /\b(?:whereas|unlike|except|difference between|only product)\b|제외|(?<!\p{L})달리(?!\p{L})/u;
const englishDenial = /\b(?:not|never|cannot|unavailable|(?:isn|aren|doesn|don|didn|can|won) t)\b/u;
const koreanSupportDenial =
  /지원하지|(?:(?:지원|제공|포함|허용|가능|작동|동작)[이은도]? ?|(?:사용|이용)[이은도] ?)(?:(?:하|되)지(?:는|도)? (?:않|못)|안 [되돼됩])|(?:사용|이용|지원|제공)할 수 없|미지원|안 (?:됩니다|돼요|된다)|불가능?(?:합니다|하다|해요|함)/u;
// 「내보낼 수 없는 웹 앱입니다」처럼 제품 자체를 꾸미는 부정은 그 제품의 미지원을 말한다.
// 「읽지 않은 메시지」「놓치지 않는 일정」「다른 사람이 볼 수 없는 메모」는 기능이 다루는 것을 꾸민다.
const productEnding =
  '(?:서비스|앱|제품|도구|프로그램|플랫폼|버전)(?:입니다|이에요|예요|이며|이고|이다|(?:을|를) 제공)';
const itemNegation = String.raw`(?<=${itemProgress})지 \p{L}+ ${trackedItem}(?!\p{L}* ${productEnding})`;
const productNegation = String.raw`(?:(?!${itemNegation})(?<!놓치|잊|잃어버리|끊기|멈추|유출되|노출되)지 (?:않는|않은|못하는)|(?<!(?:다른 \p{L}+|타인이|남이|외부에서|아무도) (?:\p{L}+ )?\p{L}+ )수 없는|안 되는)`;
const productModifiers = String.raw`(?:(?!\p{L}*(?:도|는|을|를|가|에게|에서) )[\p{L}\p{N}]+ ){0,2}`;
const koreanProductDenial = new RegExp(
  String.raw`${productNegation} (?:${productModifiers}${productEnding}|기능(?:입니다|이에요|예요|이며|이고|이다))`,
  'u'
);
// 「로그인하지 않은 사람」처럼 뒤의 명사나 서술을 꾸미는 부정은 기능의 지원을 부정하지 않는다.
const koreanPredicateDenial =
  /않(?!(?:은|는|을|던|았던|도록|게|아도|고도|으면|더라도|는지|은지)(?!\p{L})|고(?!\p{L}).* 수 있)|수 없(?!(?:는|을|던|었던|도록|게|어도|으면|더라도|는지|이)(?!\p{L}))/u;
const negativeAttribution = new RegExp(
  [englishDenial, koreanSupportDenial, koreanProductDenial, koreanPredicateDenial]
    .map(pattern => pattern.source)
    .join('|'),
  'u'
);
const comparisonClauseBoundary = /[,;:]|\b(?:and|but|while|although)\b|그리고|반면|하지만/iu;
const comparisonContrast = /\b(?:but|while|although)\b|반면|하지만/u;
const delegatedClaim = /\b(?:allows?|lets?|enables?|helps?)\s+[^,;:.]*\b(?:offer|provide|support|charge)\b/iu;
const comparisonPredicate =
  /^(?:both\s+)?(?:does|doesn|do|don|can|cannot|may|will|now|currently|never|no longer|is|are|has|have|offers?|supports?|provides?|includes?|charges?|requires?|allows?|lets?|features?|omits?|limits?|restricts?)\b/u;
const paymentContinuation = /^(?:a )?(?:paid subscription|paid plan|payment|additional fee|extra fee) is required$/u;
const productConnectives = [' and ', '와 ', '과 ', ' 및 '];
const exclusivePrefixes = ['only ', 'only in ', 'only for ', 'exclusive to ', 'exclusively in ', 'but ', 'without '];
const separateOffering = /\b(?:separate|sibling|companion)(?: \p{L}+){0,2} (?:product|application|app|service)\b/u;
const identitySentences = new Intl.Segmenter(undefined, { granularity: 'sentence' });
const identityContinuation = /^(?:it|(?:this|the) (?:product|application|app|service))\b/u;
const githubProductSections = new Set([
  'about',
  'customer-stories',
  'enterprise',
  'features',
  'platform',
  'pricing',
  'resources',
  'security',
  'solutions',
  'trust-center',
]);

export function maskCalendarAbbreviationStops(text: string): string {
  return text.replace(/\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.(?=\s+\d)/giu, '$1 ');
}

function hasFollowingSentence(excerpt: string): boolean {
  const text = maskCalendarAbbreviationStops(excerpt)
    .replace(/\b([Ee]\.g|[Ii]\.e|[Vv]s)\.(?=\s)/gu, '$1')
    .replace(/\b(Inc|Ltd|Corp|Co|etc)\.(?=\s+\p{Ll})/gu, '$1');
  return /\p{Sentence_Terminal}\s+\S/u.test(text);
}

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

function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return '';
  }
}

function githubPath(url: URL): string[] {
  return url.pathname
    .split('/')
    .filter(Boolean)
    .map(decodePathSegment)
    .map(part => part.toLowerCase());
}

function isGitHubRepositoryPublication(url: URL): boolean {
  const [, , page, ref, ...filePath] = githubPath(url);
  if (page === undefined || page === 'releases') return true;
  if (page !== 'blob' || !ref || filePath.length === 0) return false;
  if (ref === 'refs') return filePath[0] === 'heads' && filePath.length >= 3;
  // A named repository ref identifies published files without relying on a network-wide object ID.
  return /^[a-z0-9_.-]+$/u.test(ref) && !/^[0-9a-f]{4,}$/u.test(ref);
}

function pathProductName(segment: string | undefined): string {
  return segment ? productWords(decodePathSegment(segment)) : '';
}

function productPath(url: URL): { name: string; explicit: boolean } {
  const segments = url.pathname.split('/').filter(Boolean);
  const productIndex = segments.findIndex(segment => /^products?$/i.test(decodePathSegment(segment)));
  const explicit = productIndex >= 0;
  const segment = explicit ? segments[productIndex + 1] : segments.length === 1 ? segments[0] : undefined;
  return { name: pathProductName(segment), explicit };
}

export function explicitResearchProductName(url: URL): string | undefined {
  const path = productPath(url);
  return path.explicit && path.name ? path.name : undefined;
}

const storeHostnames = new Set([
  'addons.mozilla.org',
  'apps.apple.com',
  'apps.microsoft.com',
  'chrome.google.com',
  'chromewebstore.google.com',
  'itunes.apple.com',
  'microsoftedge.microsoft.com',
  'play.google.com',
]);
const localePathSegment = /^(?:intl|[a-z]{2}(?:[-_][a-z]{4})?(?:[-_](?:[a-z]{2}|\d{3}))?)$/iu;
const genericPathSegment =
  /^(?:about|default|downloads?|features?|home|index|landing|main|overview|page|pricing|products?|services?)$/iu;

// 홈이 스스로 넘어간 탭은 제품이 아니라 진열이다. 한 글자 경로도 제품 이름으로 검색할 수 없다.
const homeTabSegment =
  /^(?:.|best|comics?|e-?books?|rank(?:ing|ings)?|recommend(?:ed|ations?)?|만화|랭킹|순위|전자책|추천)$/iu;

/** 회사 사이트의 하위 경로가 소개하는 제품을 검색어에 쓸 이름으로 읽는다. 홈과 스토어 주소는 빈 문자열이다. */
export function searchableProductName(url: URL): string {
  if (storeHostnames.has(url.hostname)) return '';
  const segments = url.pathname
    .split('/')
    .map(segment => decodePathSegment(segment).replace(/\.(?:aspx?|do|html?|jsp|php)$/iu, ''));
  const afterProducts = segments.slice(segments.findIndex(segment => /^products?$/iu.test(segment)) + 1);
  const isName = (segment: string) => /\p{L}/u.test(segment) && !genericPathSegment.test(segment);
  const isProductPath = afterProducts.length < segments.length;
  const name = isProductPath
    ? afterProducts.find(isName)
    : segments.filter(segment => isName(segment) && !localePathSegment.test(segment)).pop();
  if (!name || (!isProductPath && homeTabSegment.test(name))) return '';
  return name.replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
}

function publisherHost(url: URL): string {
  return url.hostname.replace(/^www\./u, '');
}

// 「스위트: 메일, 캘린더, 문서」의 메일처럼 사이트 이름과 나뉜 자리에 나열된 이름은 사이트의 하위 제품일 수 있다.
function listsAmongProducts(title: string, name: string): boolean {
  const sections = title.split(/[:|]|\s[-–—]\s/u).filter(section => productWords(section));
  if (sections.length < 2) return false;
  return sections.some((section, index) => {
    const phrases = section.split(/[,、]/u).map(productWords);
    // 「차가 필요할 땐, 쏘카」는 나열이 아니라 소개 문구와 이름이다.
    if (phrases.length === 2 && (phrases[1] === name || (index === 0 && phrases[0] === name))) return false;
    const items = section.split(/[,、·/&+]|(?<=\p{L})[와과]\s|\s(?:및|and)\s/u).map(productWords);
    return items.length > 1 && items.includes(name);
  });
}

function isLocalePath(url: URL): boolean {
  const segments = url.pathname.split('/').filter(Boolean);
  return segments.length === 1 && localePathSegment.test(decodePathSegment(segments[0]!));
}

function isHomePath(url: URL): boolean {
  return url.pathname === '/' || isLocalePath(url);
}

// 「/hr」이 「Suite HR」의 주소이듯 이름에 그대로 들어 있는 경로는 언어 표시가 아니라 제품 경로다.
function requestedProductPath(inputUrl: URL, displayName: string): { name: string; explicit: boolean } {
  const path = productPath(inputUrl);
  const isLocale = localePathSegment.test(path.name.replace(/ /gu, '-')) && !containsName(displayName, path.name);
  return isLocale && publisherHost(inputUrl) !== 'github.com' ? { ...path, name: '' } : path;
}

const publicSuffixLabel = /^(?:ac|co|com|edu|go|gov|ne|net|or|org|pe|re)$/u;

function hostLabelsOf(url: URL): string[] {
  const labels = url.hostname.split('.');
  const registered = publisherHost(url).split('.');
  const [suffix, country] = registered.slice(-2);
  const hasPublicSuffix =
    registered.length > 2 && country?.length === 2 && suffix !== undefined && publicSuffixLabel.test(suffix);
  return labels.slice(0, hasPublicSuffix ? -2 : -1);
}

function identifiesOtherProductPage(inputUrl: URL, inputName: string, sourceUrl: URL, citedName: string): boolean {
  if (!inputName || publisherHost(inputUrl) !== publisherHost(sourceUrl)) return false;
  const { name: sourceName, explicit } = productPath(sourceUrl);
  const rootedInput = isHomePath(inputUrl) && inputName !== productPath(inputUrl).name;
  const candidates =
    sourceName || !rootedInput ? [sourceName] : sourceUrl.pathname.split('/').filter(Boolean).map(pathProductName);
  return candidates.some(
    candidate =>
      candidate !== inputName &&
      containsName(citedName, candidate) &&
      (explicit ||
        !containsName(citedName, inputName) ||
        (rootedInput && (citedName === `${inputName} ${candidate}` || citedName === `${candidate} by ${inputName}`)))
  );
}

const companyPathSegment =
  /^(?:blog|careers?|changelog|company|contact|customers?|docs|documentation|download|enterprise|faqs?|guides?|help|help-center|integrations?|learn|legal|news|plans?|press|privacy|releases?|resources|security|solutions?|support|templates?|terms|updates?|use-cases?)$/iu;

function productPathSegments(url: URL): string[] {
  const segments = url.pathname.split('/').filter(Boolean).map(decodePathSegment);
  return segments.length > 0 && localePathSegment.test(segments[0]!) ? segments.slice(1) : segments;
}

function isOtherStoreApp(inputUrl: URL, sourceUrl: URL): boolean {
  const requested = storeAppId(inputUrl);
  const cited = storeAppId(sourceUrl);
  return !!requested && !!cited && requested !== cited && publisherHost(inputUrl) === publisherHost(sourceUrl);
}

/** 입력한 사이트의 페이지가 조사 대상이 아닌 다른 제품의 경로인지 읽는다. 요금·도움말 같은 공용 페이지는 아니다. */
export function isOtherProductPath(inputUrl: URL, sourceUrl: URL, targetNames: readonly string[]): boolean {
  if (storeAppId(inputUrl)) return isOtherStoreApp(inputUrl, sourceUrl);
  const requested = productPathSegments(inputUrl);
  const cited = productPathSegments(sourceUrl);
  const namesOther = (segment: string | undefined) =>
    segment !== undefined &&
    !genericPathSegment.test(segment) &&
    !companyPathSegment.test(segment) &&
    ![...targetNames, ...requested.map(productWords)].includes(productWords(segment));

  const explicit = cited.findIndex(segment => /^products?$/iu.test(segment));
  if (explicit >= 0) return namesOther(cited[explicit + 1]);
  if (!namesProductPath(requested)) return false;
  const divergence = requested.findIndex((segment, index) => segment !== cited[index]);
  return divergence >= 0 && namesOther(cited[divergence]);
}

function namesProductPath(segments: string[]): boolean {
  return segments.some(segment => !genericPathSegment.test(segment) && !companyPathSegment.test(segment));
}

function comparisonSourceScope(inputUrl: URL, targetNames: Set<string>, citedUrl: URL) {
  const inputHost = publisherHost(inputUrl);
  if (!isSameHostOrSubdomain(citedUrl.hostname, inputHost)) return 'EXTERNAL';
  if (isOtherStoreApp(inputUrl, citedUrl)) return 'SIBLING';
  const path = productPath(citedUrl);
  if (path.explicit && path.name && !targetNames.has(path.name)) return 'SIBLING';
  return 'TARGET_SITE';
}

function classifyUnnamedQuote(
  purpose: AttributionPurpose,
  inputUrl: URL,
  targetNames: Set<string>,
  sourceUrl: string
): 'UNCONFIRMED' | undefined {
  if (purpose === 'support') return 'UNCONFIRMED';
  if (comparisonSourceScope(inputUrl, targetNames, new URL(sourceUrl)) === 'TARGET_SITE') return 'UNCONFIRMED';
}

function startsWithComparisonSubject(words: string, subject: string): boolean {
  if (comparisonSubjectParticles.some(particle => words.startsWith(`${subject}${particle} `))) return true;
  return words.startsWith(`${subject} `) && comparisonPredicate.test(words.slice(subject.length + 1));
}

function startsWithSharedComparisonSubject(words: string, names: string[]): boolean {
  if (names.length !== 2) return false;
  const [first, second] = names;
  return productConnectives.some(connective =>
    [`${first}${connective}${second}`, `${second}${connective}${first}`].some(
      subject => startsWithComparisonSubject(words, subject) || startsWithComparisonSubject(words, `both ${subject}`)
    )
  );
}

function containsTargetComparisonClaim(excerpt: string, names: string[], targetNames: Set<string>): boolean {
  const claim = comparisonExcerptClaim(excerpt);
  return (
    startsWithSharedComparisonSubject(productWords(claim), [...new Set(names)]) ||
    claim
      .split(comparisonClauseBoundary)
      .map(productWords)
      .some(clause => [...targetNames].some(name => startsWithComparisonSubject(clause, name)))
  );
}

function inspectComparisonAttribution(excerpt: string, names: string[], competingNames: string[]) {
  const claim = comparisonExcerptClaim(excerpt);
  const claimWords = productWords(claim);
  const firstClause = productWords(claim.split(comparisonClauseBoundary, 1)[0]!);
  const startsWithTarget =
    !competingNames.length && names.some(product => startsWithComparisonSubject(firstClause, product));
  const sharedClaim =
    competingNames.length > 0 && !/[,;:]/u.test(claim) && startsWithSharedComparisonSubject(claimWords, names);
  const denialWords = sharedClaim ? claimWords : firstClause;
  const directlyAttributedDenial = (startsWithTarget || sharedClaim) && negativeAttribution.test(denialWords);
  const remainingClause = claimWords.slice(firstClause.length).trim();
  const attributableDenial = directlyAttributedDenial && paymentContinuation.test(remainingClause);
  const attributed =
    !comparisonContrast.test(claimWords) &&
    !delegatedClaim.test(claim) &&
    (sharedClaim || (startsWithTarget && (firstClause === claimWords || attributableDenial)));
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
    hasFollowingSentence(excerpt) ||
    limitedToAnotherProduct ||
    !sharesAttribution(excerptWords, uniqueNames)
  );
}

export function createFeatureProductScope(
  inputUrl: URL,
  name: string,
  identityAnchors: ReadonlyArray<{ url: string; title: string; excerpt: string; passages: readonly string[] }>
) {
  const displayName = productWords(name);
  const { name: pathName, explicit } = requestedProductPath(inputUrl, displayName);
  const isHomeInput = !pathName && isHomePath(inputUrl);
  const hostLabels = hostLabelsOf(inputUrl);
  const vendorLabels = hostLabels.filter(
    label => !/^(?:www|docs|help|support|app|apps|product|products|co)$/u.test(label)
  );
  const brandedNames = vendorLabels.flatMap(label => {
    const vendor = productWords(label);
    return [`${vendor} ${pathName}`, `${pathName} by ${vendor}`];
  });
  const identitySources = identityAnchors.map(anchor => {
    const words = productWords(anchor.excerpt);
    const context = anchor.passages.flatMap(passage => {
      const sentences = Array.from(identitySentences.segment(passage), item => productWords(item.segment));
      return sentences.flatMap((sentence, index) => {
        if (!containsName(sentence, words)) return [];
        const next = sentences[index + 1];
        return [next && identityContinuation.test(next) ? sentence + ' ' + next : sentence];
      });
    });
    return { url: new URL(anchor.url), rawTitle: anchor.title, title: productWords(anchor.title), words, context };
  });
  const requestedPath = inputUrl.pathname.replace(/\/+$/u, '');
  const publisherHostname = publisherHost(inputUrl);
  const onPublisherOrigin = (url: URL) =>
    publisherHost(url) === publisherHostname && url.protocol === inputUrl.protocol && url.port === inputUrl.port;
  const isGitHub = publisherHostname === 'github.com';
  const [repositoryOwner, repositoryName] = isGitHub ? githubPath(inputUrl) : [];
  const isGitHubProduct = isGitHub && (!repositoryOwner || githubProductSections.has(repositoryOwner));
  const isGitHubRepository = isGitHub && !isGitHubProduct && !!repositoryName;
  const inRequestedRepository = (url: URL) => {
    const [owner, name] = githubPath(url);
    return owner === repositoryOwner && name === repositoryName;
  };
  const isDirectIdentity = (words: string) => words === displayName || startsWithSubject(words, displayName);
  const hasProductIdentityExcerpt = (source: (typeof identitySources)[number]) =>
    onPublisherOrigin(source.url) &&
    isDirectIdentity(source.words) &&
    !separateOffering.test(source.words) &&
    !source.context.some(sentence => isDirectIdentity(sentence) && separateOffering.test(sentence));
  const identifiesPublisher = (source: (typeof identitySources)[number]) =>
    hasProductIdentityExcerpt(source) && isDirectIdentity(source.title);
  // 스토어는 앱마다 경로가 같거나 앱 이름에 따라 달라져 앱 ID로만 같은 앱인지 안다.
  const requestedAppId = storeAppId(inputUrl);
  const isRequestedPath = (url: URL) =>
    requestedAppId ? storeAppId(url) === requestedAppId : url.pathname.replace(/\/+$/u, '') === requestedPath;
  const isInRequestedPath = (url: URL) =>
    isRequestedPath(url) || (!requestedAppId && url.pathname.startsWith(`${requestedPath}/`));
  const isBrandedAlias = brandedNames.some(alias => displayName === alias || displayName === `${alias} for business`);
  const sourceNamedAlias =
    !!pathName &&
    identitySources.some(
      source =>
        hasProductIdentityExcerpt(source) &&
        ((isBrandedAlias &&
          (productPath(source.url).name === pathName || source.url.pathname.startsWith(`${requestedPath}/`))) ||
          (explicit &&
            containsName(displayName, pathName) &&
            isRequestedPath(source.url) &&
            identifiesPublisher(source)))
    );
  const targetNames = new Set([displayName]);
  if (pathName && (displayName === pathName || sourceNamedAlias)) targetNames.add(pathName);
  const hostProductName = productWords(vendorLabels[vendorLabels.length - 1] ?? '');
  const rootProductName = !pathName ? (isGitHubRepository ? productWords(repositoryName) : hostProductName) : '';
  const inputProductName = pathName || rootProductName;
  const firstHostLabel = productWords(hostLabels[0] ?? '');
  const namesSubdomainProduct =
    !pathName &&
    hostLabels.length > 1 &&
    vendorLabels.includes(firstHostLabel) &&
    containsName(displayName, firstHostLabel);
  const localizedRootName = isHomeInput && /(?!\p{Script=Latin})\p{L}/u.test(displayName);
  const compactDisplayName = displayName.replace(/ /gu, '');
  const marketingHostname =
    isHomeInput &&
    compactDisplayName.length >= 3 &&
    ['use', 'get', 'try'].some(prefix => hostProductName.replace(/ /gu, '') === prefix + compactDisplayName);
  const homeTitleNamesTarget = (title: string) =>
    mentionsName(title, displayName) &&
    (localizedRootName || containsName(displayName, hostProductName) || !mentionsName(title, hostProductName));
  const confirmedRootName = identitySources.some(
    source =>
      (isHomeInput &&
        !isGitHub &&
        isHomePath(source.url) &&
        hasProductIdentityExcerpt(source) &&
        homeTitleNamesTarget(source.title) &&
        !listsAmongProducts(source.rawTitle, displayName)) ||
      (identifiesPublisher(source) &&
        (isGitHubRepository
          ? inRequestedRepository(source.url) && isGitHubRepositoryPublication(source.url)
          : isRequestedPath(source.url) ||
            (localizedRootName && /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?about\/?$/iu.test(source.url.pathname)) ||
            (marketingHostname && /^\/(?:about|docs(?:\/(?:overview|introduction))?)\/?$/iu.test(source.url.pathname))))
  );
  const requiresRootBinding =
    !pathName &&
    displayName !== rootProductName &&
    !(namesSubdomainProduct && firstHostLabel !== rootProductName) &&
    !confirmedRootName;
  if (!pathName && hostLabels.length > 1 && firstHostLabel !== 'www' && containsName(displayName, firstHostLabel)) {
    targetNames.add(firstHostLabel);
  }
  if (displayName === pathName && pathName) {
    for (const branded of brandedNames) targetNames.add(branded);
  }

  if (
    (explicit && pathName && !targetNames.has(pathName)) ||
    identitySources.some(source => identifiesOtherProductPage(inputUrl, inputProductName, source.url, displayName))
  ) {
    targetNames.clear();
  }
  if (requiresRootBinding) {
    targetNames.clear();
    if (rootProductName) targetNames.add(rootProductName);
  }
  if (
    pathName &&
    !explicit &&
    !confirmedRootName &&
    targetNames.has(displayName) &&
    !targetNames.has(pathName) &&
    displayName !== hostProductName
  ) {
    targetNames.clear();
    targetNames.add(pathName);
  }

  const comparisonNames =
    requiresRootBinding &&
    identitySources.some(
      source =>
        comparisonSourceScope(inputUrl, targetNames, source.url) === 'TARGET_SITE' &&
        isDirectIdentity(source.words) &&
        !identifiesOtherProductPage(inputUrl, inputProductName, source.url, displayName)
    )
      ? new Set([...targetNames, displayName])
      : targetNames;
  const sourceProductNames = new Set([...targetNames, inputProductName].filter(Boolean));
  const pathSegments = requestedPath.split('/').filter(Boolean).map(decodePathSegment);
  const localizedHostPage =
    displayName === hostProductName &&
    /^[a-z]{2,3}(?:-[a-z]{4})?(?:-(?:[a-z]{2}|\d{3}))?$/iu.test(pathSegments[0] ?? '');
  const ownSiteIdentity =
    !isGitHubRepository &&
    displayName === hostProductName &&
    identitySources.some(
      source =>
        (source.url.pathname === '/' && hasProductIdentityExcerpt(source)) ||
        (pathSegments.length === 2 &&
          pathSegments[0] === 'features' &&
          isRequestedPath(source.url) &&
          identifiesPublisher(source))
    );
  const sitePublisherIsNamed =
    ownSiteIdentity || (explicit && (displayName === hostProductName || (isBrandedAlias && sourceNamedAlias)));
  const needsPublisherPath =
    !!requestedAppId ||
    (!sitePublisherIsNamed &&
      !localizedHostPage &&
      (pathSegments.length > 1 ||
        (!!pathName &&
          pathName !== hostProductName &&
          (displayName === pathName ||
            identitySources.some(source => isInRequestedPath(source.url) && hasProductIdentityExcerpt(source))))));
  // An ordinary nested path can identify a tenant or repository on a shared host.
  const inPublisherPath = (url: URL) =>
    isGitHubRepository ? inRequestedRepository(url) : !needsPublisherPath || isInRequestedPath(url);
  const isOtherTenant = (url: URL) => onPublisherOrigin(url) && !inPublisherPath(url);
  const isGitHubUserContent = (url: URL) => {
    if (!isGitHub || !onPublisherOrigin(url)) return false;
    const [section, , page] = githubPath(url);
    // Platform-wide claims require GitHub's own product pages or verified organization.
    if (isGitHubProduct && section !== undefined && section !== 'github' && !githubProductSections.has(section))
      return true;
    const onVendorRepository = isGitHubProduct && section === 'github';
    return (
      (isGitHubRepository || onVendorRepository) &&
      !!page &&
      /^(?:compare|issues|discussions|pull|pulls|wiki)$/u.test(page)
    );
  };
  const isSiblingSource = (sourceUrl: string) => {
    const url = new URL(sourceUrl);
    return (
      isOtherTenant(url) ||
      isGitHubUserContent(url) ||
      comparisonSourceScope(inputUrl, sourceProductNames, url) === 'SIBLING'
    );
  };
  const isRequestedPublisher = (sourceUrl: string) => {
    const url = new URL(sourceUrl);
    const onVendorRepository = isGitHubProduct && githubPath(url)[0] === 'github';
    return (
      onPublisherOrigin(url) &&
      inPublisherPath(url) &&
      !isGitHubUserContent(url) &&
      (!(isGitHubRepository || onVendorRepository) || isGitHubRepositoryPublication(url))
    );
  };

  const classify = (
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
    const namedTarget = names.some(product => targetNames.has(product));
    if (purpose === 'comparison') {
      const citedSite =
        isOtherTenant(citedUrl) || isGitHubUserContent(citedUrl)
          ? 'SIBLING'
          : comparisonSourceScope(inputUrl, targetNames, citedUrl);
      if (citedSite === 'SIBLING' || !namedTarget) {
        const claimTargets = citedSite === 'TARGET_SITE' ? comparisonNames : targetNames;
        const mentionedNames = [...names, ...[...claimTargets].filter(mentioned)];
        return containsTargetComparisonClaim(excerpt, mentionedNames, claimTargets) ? 'UNCONFIRMED' : undefined;
      }
    }
    if (namedTarget) {
      if (purpose === 'support') {
        if (
          isSiblingSource(sourceUrl) ||
          names.some(product => identifiesOtherProductPage(inputUrl, inputProductName, citedUrl, product))
        )
          return missingTarget;
      }
      const competingNames = names.filter(product => !targetNames.has(product));
      return needsTargetAttributionReview(excerpt, excerptWords, names, competingNames, purpose)
        ? 'UNCONFIRMED'
        : 'TARGET';
    }
    if ([...targetNames].some(mentioned)) return missingTarget;
    return names.some(product => identifiesOtherProductPage(inputUrl, inputProductName, citedUrl, product))
      ? 'OTHER'
      : missingTarget;
  };

  return Object.assign(classify, { targetNames: [...targetNames], isSiblingSource, isRequestedPublisher });
}
