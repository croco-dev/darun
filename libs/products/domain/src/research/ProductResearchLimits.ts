import { isProductFeatureTextTooLong, PRODUCT_FEATURE_TEXT_LIMITS } from '../feature/ProductFeatureText';
import type { ReviewedResearchFeature } from '../repositories/ProductResearchMaterializationRepository';

export { groupResearchEvidenceAnchors, hasOnlyRepublishedExternalEvidence } from './ProductResearchEvidence';

export {
  normalizeResearchCandidateUrl,
  normalizeResearchRequestUrl,
  normalizeReviewedResearchUrl,
} from './ProductResearchUrl';

export function normalizeReviewedResearchText(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export const PRODUCT_RESEARCH_FEATURE_AVAILABILITY_PROMPT_VERSION = 'research-v6';

export const PRODUCT_RESEARCH_FEATURE_CONDITIONS_PROMPT_VERSION = 'research-v4';
export const PRODUCT_RESEARCH_SOURCE_COMPARISON_PROMPT_VERSION = 'research-v5';
export const PRODUCT_RESEARCH_FEATURE_NAME_MAX_LENGTH = PRODUCT_FEATURE_TEXT_LIMITS.name;
export const PRODUCT_RESEARCH_FEATURE_SUMMARY_MAX_LENGTH = PRODUCT_FEATURE_TEXT_LIMITS.summary;
export const PRODUCT_RESEARCH_FEATURE_EMOJI_MAX_LENGTH = PRODUCT_FEATURE_TEXT_LIMITS.emoji;
export const PRODUCT_RESEARCH_MAX_TAGS = 10;

export function normalizeResearchTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  return tags
    .map(tag => tag.trim().replace(/\s+/g, ' '))
    .filter(tag => {
      const key = tag.toLowerCase();
      if (!tag || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function normalizeResearchFeatureSummary(summary: string): string {
  return summary.trim().replace(/\s+/g, ' ');
}

export function inspectReviewedResearchFeature(feature: ReviewedResearchFeature) {
  const name = feature.name.trim().replace(/\s+/g, ' ');
  const summary = normalizeResearchFeatureSummary(feature.summary);
  const emoji = (feature.emoji || '✨').trim() || '✨';
  return {
    feature: { name, summary, emoji },
    invalidName: !name || isProductFeatureTextTooLong('name', name),
    missingSummary: !summary,
    summaryTooLong: isProductFeatureTextTooLong('summary', summary),
    emojiTooLong: isProductFeatureTextTooLong('emoji', emoji),
  };
}
export const PRODUCT_RESEARCH_SUPPLEMENT_QUESTION_LIMIT = 500;
export const PRODUCT_RESEARCH_EVIDENCE_SNIPPET_LIMIT = 300;
