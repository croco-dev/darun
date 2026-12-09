import { cn, focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { TierTabLabel } from './TierTabLabel';

const tiers = [
  { id: '1', label: '1티어' },
  { id: '2', label: '2티어' },
  { id: '3', label: '3티어' },
  { id: '0', label: '티어 없음' },
];

export function TierTabs({ currentTier }: { currentTier: string }) {
  return (
    <div className="w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="flex w-max min-w-full gap-1">
        {tiers.map(tier => {
          const isActive = currentTier === tier.id;

          return (
            <Link
              key={tier.id}
              href={`/?tier=${tier.id}`}
              className={cn(
                'relative -mb-px inline-flex min-h-11 items-center rounded-t-lg px-3 text-sm transition-colors motion-reduce:transition-none',
                focusRingClassName,
                // The scroll container clips outer rings, so the tab draws its focus ring inside.
                'focus-visible:ring-inset focus-visible:ring-offset-0',
                isActive ? 'font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground'
              )}
              aria-current={isActive ? 'page' : undefined}
            >
              <TierTabLabel label={tier.label} isActive={isActive} />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
