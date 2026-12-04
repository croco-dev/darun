import type { NormalizedResearchSource, ResearchAnchor, ResearchFeatureAvailability } from '@darun/products-domain';
import { normalizeReviewedResearchText } from '@darun/products-domain/research';

const sentences = new Intl.Segmenter(undefined, { granularity: 'sentence' });
const betaTransition =
  /\b(?:out of beta|graduat\w* from beta|no longer in beta|formerly in beta)\b|베타(?:를)?\s*(?:종료하고|마치고)/iu;
const followsEarlierStage =
  /\b(?:after (?:the )?(?:beta|announcement|preview)|previously announced)\b|(?:베타|예고)\s*(?:이후|를\s*거쳐)/iu;
const beta = /\b(?:beta|early access)\b|베타|얼리\s*액세스/iu;
const betaAudience =
  /\b(?:invited|invitation|selected (?:users|customers|workspaces)|limited rollout|waitlist)\b|초대|일부\s*(?:사용자|고객)|대기\s*목록/iu;
const restrictedAvailability =
  /\b(?:invite[- ]only|by invitation only|limited rollout|waitlist)\b|\b(?:available|open|accessible)\s+(?:only\s+)?(?:to|for)\s+invited\b|\b(?:available|open|accessible)\s+only\s+(?:to|for)\b|초대제|초대받은[^.!?]*(?:한해|만)/iu;
const planned =
  /\b(?:upcoming|coming soon|(?:planned|scheduled) (?:for|to)|plans? to|set to|expected to|not yet|(?:release|launch) date|(?:launches|releases) on|(?:will|would)\b[^.!?]{0,60}\b(?:available|release[ds]?|launch(?:ed)?|support(?:ed)?|open (?:an? )?(?:private )?beta))\b|(?:출시|제공|지원|공개)\s*(?:할\s*)?(?:예정|계획|예고)|정식\s*(?:출시|공개|제공)\s*(?:하면|되면|할\s*경우)|아직[^.!?]*(?:않|없)/iu;
const released =
  /\b(?:generally available|officially (?:released|launched)|(?:reached|entered) general availability|(?:released|launched)\b[^.!?]{0,100}\bto all (?:users|customers|workspaces))\b|정식\s*(?:출시|공개|제공)(?:했|했습|되었|됐|합니|됩니)|(?:출시|공개)했습니다/iu;
const negatedRelease = /\b(?:not|never|won't|isn't|aren't|wasn't|no longer|if|when)\b|(?:미출시|아니|않|취소|중단)/iu;
const continuation =
  /^(?:(?:the|this) (?:beta|preview)|access|participation|(?:이번|해당|이)\s*베타|참여\s*대상|이용\s*대상)/iu;
const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const writtenDate = new RegExp(`\\b(${months.join('|')})\\s+(?:(\\d{1,2}),?\\s+)?(20\\d{2})\\b`, 'i');
const numericDate = /\b(20\d{2})[-.](\d{1,2})[-.](\d{1,2})\b|\b(20\d{2})년\s*(\d{1,2})월(?:\s*(\d{1,2})일)?/u;

function classify(excerpt: string): ResearchFeatureAvailability['stage'] | undefined {
  const text = excerpt.replace(betaTransition, '');
  if (planned.test(text)) return 'PLANNED';
  if (beta.test(text) || restrictedAvailability.test(text)) return 'LIMITED_BETA';
  if (released.test(text)) return negatedRelease.test(text) ? 'PLANNED' : 'RELEASED';
}

function quotedDateRange(excerpt: string): readonly [number, number] | undefined {
  const numberDates = [...excerpt.matchAll(new RegExp(numericDate, 'gu'))];
  const wordDates = [...excerpt.matchAll(new RegExp(writtenDate, 'gi'))];
  if (numberDates.length + wordDates.length > 1) return;
  const [numbers] = numberDates;
  const [words] = wordDates;
  const yearOnly = /\b(?:in|as of) (20\d{2})\b|\b(20\d{2})년/u.exec(excerpt);
  const year = Number(numbers?.[1] ?? numbers?.[4] ?? words?.[3] ?? yearOnly?.[1] ?? yearOnly?.[2]);
  if (!year) return;
  const month = numbers
    ? Number(numbers[2] ?? numbers[5])
    : words
      ? months.findIndex(name => name.toLowerCase() === words[1]!.toLowerCase()) + 1
      : 0;
  const dayText = numbers?.[3] ?? numbers?.[6] ?? words?.[2];
  const day = dayText === undefined ? undefined : Number(dayText);
  if ((numbers && !month) || month > 12 || (day !== undefined && day < 1)) return;
  if (!month) return [Date.UTC(year, 0, 1), Date.UTC(year, 11, 31)];
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day !== undefined && day > last) return;
  return [Date.UTC(year, month - 1, day ?? 1), Date.UTC(year, month - 1, day ?? last)];
}

function normalizedWords(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}

function identifiesFeatureRelease(excerpt: string, featureName: string, productName: string) {
  const subject = excerpt.replace(
    /^(?:(?:on |in |as of )?(?:\d{4}[-.]\d{1,2}[-.]\d{1,2}|[a-z]+ \d{1,2},? \d{4}|\d{4}|\d{4}년\s*\d{1,2}월\s*\d{1,2}일)[,\s]+)/iu,
    ''
  );
  const text = normalizedWords(subject);
  const product = normalizedWords(productName);
  const feature = normalizedWords(featureName);
  if (!product || !feature) return false;
  const productSubject = ['', '은', '는', '이', '가']
    .map(suffix => `${product}${suffix} `)
    .find(prefix => text.startsWith(prefix));
  if (!productSubject) return text.startsWith(`${feature} is `) && text.endsWith(` in ${product}`);

  const predicate = text.slice(productSubject.length).replace(/^s /u, '');
  const hasFeature = (clause: string) =>
    ['', '은', '는', '이', '가', '을', '를'].some(suffix => {
      const named = `${feature}${suffix}`;
      if (clause === named) return true;
      return (
        clause.startsWith(`${named} `) &&
        /^(?:is|are|was|were|has|have|entered|reached|to|for|on|as|out|after|정식)\b|^정식 /u.test(
          clause.slice(named.length + 1)
        )
      );
    });
  const releaseObject = /\b(?:released|launched) (.+)$/u.exec(predicate)?.[1];
  return hasFeature(predicate) || (releaseObject !== undefined && hasFeature(releaseObject));
}

function currentRelease(release: ResearchAnchor, earlier: ResearchAnchor): boolean {
  const releaseDate = quotedDateRange(release.excerpt);
  const earlierDate = quotedDateRange(earlier.excerpt);
  if (releaseDate && earlierDate) return releaseDate[0] > earlierDate[1];
  return betaTransition.test(release.excerpt) || followsEarlierStage.test(release.excerpt);
}

function sourceContexts(anchor: ResearchAnchor, source: NormalizedResearchSource): string[] {
  return [source.title, source.snippet, ...source.extraSnippets].flatMap(passage => {
    const parts = Array.from(sentences.segment(normalizeReviewedResearchText(passage)), item => item.segment.trim());
    return parts.flatMap((sentence, index) => {
      if (!sentence.includes(anchor.excerpt)) return [];
      const next = parts[index + 1];
      return [
        classify(sentence) === 'LIMITED_BETA' && next && continuation.test(next) && betaAudience.test(next)
          ? `${sentence} ${next}`
          : sentence,
      ];
    });
  });
}

export function determineResearchFeatureAvailability(
  featureName: string,
  productName: string,
  anchors: ResearchAnchor[],
  sources: Map<string, NormalizedResearchSource>
): ResearchFeatureAvailability | undefined {
  const held: ResearchFeatureAvailability[] = [];
  const releases: ResearchFeatureAvailability[] = [];
  for (const anchor of anchors) {
    const source = sources.get(anchor.sourceId);
    if (!source) continue;
    const contexts = sourceContexts(anchor, source);
    const excerpts = contexts.length > 0 ? contexts : [anchor.excerpt];
    const states = excerpts.map(excerpt => ({ stage: classify(excerpt), excerpt }));
    for (const { stage, excerpt } of states) {
      if (stage === 'LIMITED_BETA' || stage === 'PLANNED') held.push({ stage, anchor: { ...anchor, excerpt } });
    }
    if (
      anchor.productScope === 'TARGET' &&
      states.every(({ stage }) => stage === 'RELEASED') &&
      classify(anchor.excerpt) === 'RELEASED' &&
      identifiesFeatureRelease(anchor.excerpt, featureName, productName)
    ) {
      releases.push({ stage: 'RELEASED', anchor });
    }
  }
  return (
    releases.find(release => held.every(candidate => currentRelease(release.anchor, candidate.anchor))) ??
    held.find(candidate => candidate.stage === 'LIMITED_BETA') ??
    held[0]
  );
}
