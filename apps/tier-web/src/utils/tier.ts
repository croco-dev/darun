export const TIER_CRITERIA_URL = 'https://slashpage.com/croco/xjqy1g2v9dnjvm6vd54z';

/** `null` is an app without a tier row (not reviewed yet); `0` is a reviewed app that received no tier. */
export type TierValue = number | null;

export const RANKED_TIERS = [1, 2, 3, 0] as const;

/** A smaller number is a higher tier, and having no tier is below all of them. */
export function isTierRaised(previous: number, next: number): boolean {
  const ranks: readonly number[] = RANKED_TIERS;
  return ranks.indexOf(next) < ranks.indexOf(previous);
}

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
      return 'Apple의 Liquid Glass 가이드라인을 지키며 아름답게 디자인한 앱들입니다.';
    case 2:
      return 'Apple의 Liquid Glass 가이드라인을 어느 정도 지키지만 완벽하지는 않은 앱들입니다.';
    case 3:
      return '키보드만 대응한 경우처럼 iOS 26 SDK를 일부만 대응한 앱들입니다.';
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
