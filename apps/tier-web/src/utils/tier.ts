export const TIER_CRITERIA_URL = 'https://slashpage.com/croco/xjqy1g2v9dnjvm6vd54z';

/** `null` is an app without a tier row (not reviewed yet); `0` is a reviewed app that received no tier. */
export type TierValue = number | null;

export const RANKED_TIERS = [1, 2, 3, 0] as const;

const PENDING_REVIEW_PARAM = 'pending';

export function getTierLabel(tier: TierValue): string {
  if (tier === null) return '검토 전';
  if (tier === 1 || tier === 2 || tier === 3) return `${tier}티어`;
  return '티어 없음';
}

/** Only an assigned 1-3 tier goes into the document title; unreviewed and tierless apps show the name alone. */
export function getAppDetailTitle(name: string, tier: TierValue) {
  return tier !== null && tier > 0 ? `${name} - ${getTierLabel(tier)}` : name;
}

export function getTierDescription(tier: TierValue): string {
  switch (tier) {
    case null:
      return '등록만 하고 아직 검토하지 않은 앱들입니다.';
    case 1:
      return '가장 먼저 살펴볼 만한 대응 앱들입니다.';
    case 2:
      return '핵심 흐름은 안정적이지만 완성도 차이가 있는 앱들입니다.';
    case 3:
      return '부분 대응 상태를 확인할 수 있는 앱들입니다.';
    default:
      return '검토했지만 티어를 주지 않은 앱들입니다.';
  }
}

export function parseTierParam(value: unknown): TierValue | undefined {
  if (value === PENDING_REVIEW_PARAM) return null;
  return typeof value === 'string' && /^[0-3]$/.test(value) ? Number(value) : undefined;
}

export function formatTierParam(tier: TierValue): string {
  return tier === null ? PENDING_REVIEW_PARAM : String(tier);
}
