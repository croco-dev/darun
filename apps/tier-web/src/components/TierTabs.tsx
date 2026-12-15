import type { TierCounts } from '@/app/apps/app-list';
import { getTierLabel, RANKED_TIERS } from '@/utils/tier';
import { cn, focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { TierTabLabel } from './TierTabLabel';

interface TierTabsProps {
  currentTier: number;
  /** `null` when the counts could not be read; tabs are then shown without numbers. */
  counts: TierCounts | null;
}

/** Empty tabs are hidden, except the one being viewed so the page still says which tier it lists. */
export function getVisibleTiers(currentTier: number, counts: TierCounts | null) {
  return RANKED_TIERS.filter(tier => {
    if (tier === currentTier) return true;
    // Without counts, the "no tier" tab may be empty, so only the numbered tiers stay visible.
    if (!counts) return tier !== 0;
    return counts[tier] > 0;
  });
}

export function TierTabs({ currentTier, counts }: TierTabsProps) {
  return (
    <div className="w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="flex w-max min-w-full gap-1">
        {getVisibleTiers(currentTier, counts).map(tier => {
          const isActive = currentTier === tier;

          return (
            <Link
              key={tier}
              href={`/?tier=${tier}`}
              className={cn(
                'relative -mb-px inline-flex min-h-11 items-center rounded-t-lg px-3 text-sm transition-colors motion-reduce:transition-none',
                focusRingClassName,
                // The scroll container clips outer rings, so the tab draws its focus ring inside.
                'focus-visible:ring-inset focus-visible:ring-offset-0',
                isActive ? 'font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground'
              )}
              aria-current={isActive ? 'page' : undefined}
            >
              <TierTabLabel label={getTierLabel(tier)} count={counts?.[tier]} isActive={isActive} />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
