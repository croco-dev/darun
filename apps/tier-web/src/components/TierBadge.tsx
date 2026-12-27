import { getTierLabel, type TierValue } from '@/utils/tier';
import { Chip, cn } from '@darun/ui';

function getToneClassName(tier: TierValue) {
  if (tier === 1) return 'border-transparent bg-dark-900 text-white';
  if (tier === 2) return 'border-transparent bg-dark-200 text-foreground';
  if (tier === 3) return 'border-dark-300 bg-background text-foreground';
  return 'border-border bg-background text-muted-foreground';
}

/** A higher tier carries more weight, so a list can be scanned without reading each label. */
export function TierBadge({ tier, className }: { tier: TierValue; className?: string }) {
  return <Chip className={cn('shadow-none', getToneClassName(tier), className)}>{getTierLabel(tier)}</Chip>;
}
