import type { NormalizedResearchSource, ResearchAnchor, ResearchFeatureAvailability } from '@darun/products-domain';
import { normalizeReviewedResearchText } from '@darun/products-domain/research';

const sentences = new Intl.Segmenter(undefined, { granularity: 'sentence' });
const betaTransition =
  /\b(?:out of beta|graduat\w* from beta|no longer in beta|formerly in beta)\b|베타(?:를)?\s*(?:종료|마치)/giu;
const beta = /\bbeta\b|\bearly access\b|베타|얼리\s*액세스/iu;
const planned =
  /\b(?:upcoming|coming soon|planned|plans? to|set to|scheduled|expected to|not yet|(?:will|would)\b[^.!?]{0,60}\b(?:available|release[ds]?|launch(?:ed)?|support(?:ed)?|open (?:an? )?(?:private )?beta))\b|(?:출시|제공|지원|공개)\s*(?:할\s*)?(?:예정|계획|예고)|아직[^.!?]*(?:않|없)/iu;
const released =
  /\b(?:now generally available|generally available|now available|officially (?:released|launched)|has (?:reached|entered) general availability)\b|정식\s*(?:출시|공개|제공)|(?:출시|공개)했습니다/iu;
const negatedRelease =
  /\b(?:not|never|won't|isn't|aren't|wasn't|no longer|if|when)\b|(?:미출시|아니|않|취소|중단|되면|하려면)/iu;
const rolloutLimit =
  /\b(?:invite[- ]only|by invitation only|limited rollout|selected (?:users|customers|workspaces)|waitlist)\b|초대(?:제|받은)|일부\s*(?:사용자|고객)|대기\s*목록/iu;

function classify(excerpt: string): ResearchFeatureAvailability['stage'] | undefined {
  const text = excerpt.replace(betaTransition, '');
  if (planned.test(text)) return 'PLANNED';
  if (beta.test(text) || rolloutLimit.test(text)) return 'LIMITED_BETA';
  if (released.test(text)) return negatedRelease.test(text) ? 'PLANNED' : 'RELEASED';
}

const availabilityWords = new Set([
  'the',
  'and',
  'with',
  'for',
  'from',
  'only',
  'now',
  'beta',
  'release',
  'released',
  'plans',
  'planned',
  'available',
]);

function subjectWords(text: string) {
  return (
    text
      .normalize('NFKC')
      .toLowerCase()
      .match(/[\p{L}\p{N}]{2,}/gu) ?? []
  );
}

function refersToSameFeature(
  featureName: string,
  productName: string,
  pending: ResearchAnchor,
  current: ResearchAnchor
) {
  const releaseWords = subjectWords(current.excerpt);
  const name = subjectWords(featureName).join(' ');
  if (name.length > 0 && ` ${releaseWords.join(' ')} `.includes(` ${name} `)) return true;

  const pendingWords = new Set(subjectWords(pending.excerpt));
  const productWords = new Set(subjectWords(productName));
  const matchingWords = new Set(
    releaseWords.filter(word => pendingWords.has(word) && !productWords.has(word) && !availabilityWords.has(word))
  );
  return matchingWords.size >= 2;
}

export function determineResearchFeatureAvailability(
  featureName: string,
  productName: string,
  anchors: ResearchAnchor[],
  sources: Map<string, NormalizedResearchSource>
): ResearchFeatureAvailability | undefined {
  let limited: ResearchFeatureAvailability | undefined;
  let expected: ResearchFeatureAvailability | undefined;
  const releases: ResearchFeatureAvailability[] = [];
  for (const anchor of anchors) {
    const source = sources.get(anchor.sourceId);
    if (!source) continue;

    // Include qualifiers immediately outside a model's clipped quotation.
    const context = [source.title, source.snippet, ...source.extraSnippets].flatMap(passage =>
      Array.from(sentences.segment(normalizeReviewedResearchText(passage)), item => item.segment.trim()).filter(
        sentence => sentence.includes(anchor.excerpt)
      )
    );
    const excerpts = context.length > 0 ? context : [anchor.excerpt];
    const evidence = excerpts.map(excerpt => ({ stage: classify(excerpt), excerpt }));
    const betaEvidence = evidence.find(item => item.stage === 'LIMITED_BETA');
    const planEvidence = evidence.find(item => item.stage === 'PLANNED');
    const releaseEvidence = evidence.find(item => item.stage === 'RELEASED');

    if (betaEvidence) {
      limited ??= { stage: 'LIMITED_BETA', anchor: { ...anchor, excerpt: betaEvidence.excerpt } };
    } else if (planEvidence) {
      expected ??= { stage: 'PLANNED', anchor: { ...anchor, excerpt: planEvidence.excerpt } };
    } else if (
      releaseEvidence &&
      anchor.productScope === 'TARGET' &&
      classify(anchor.excerpt) === 'RELEASED' &&
      evidence.every(item => item.stage === 'RELEASED')
    ) {
      releases.push({ stage: 'RELEASED', anchor });
    }
  }
  const held = limited ?? expected;
  return (
    releases.find(release => !held || refersToSameFeature(featureName, productName, held.anchor, release.anchor)) ??
    held
  );
}
