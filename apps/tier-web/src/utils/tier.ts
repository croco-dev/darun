import type { ChipColor } from '@darun/ui';

export const TIER_CRITERIA_URL = 'https://slashpage.com/croco/xjqy1g2v9dnjvm6vd54z';

// Keeps the previous blue, green and yellow tier hues while reusing the shared chip contrast pairs.
const TIER_CHIP_COLORS = {
  1: 'info',
  2: 'success',
  3: 'warning',
  0: 'filledGray',
} as const satisfies Record<number, ChipColor>;

export function getTierChipColor(tier: number | null): ChipColor {
  if (tier === 1 || tier === 2 || tier === 3) {
    return TIER_CHIP_COLORS[tier];
  }

  return TIER_CHIP_COLORS[0];
}

export function getTierLabel(tier: number | null): string {
  if (tier === 1 || tier === 2 || tier === 3) {
    return `${tier}티어`;
  }

  return '티어 없음';
}

export function getTierDescription(tier: string): string {
  switch (tier) {
    case '1':
      return '가장 먼저 살펴볼 만한 대응 앱들입니다.';
    case '2':
      return '핵심 흐름은 안정적이지만 완성도 차이가 있는 앱들입니다.';
    case '3':
      return '부분 대응 상태를 확인할 수 있는 앱들입니다.';
    default:
      return '아직 티어가 정리되지 않았거나 비교 중인 앱들입니다.';
  }
}
