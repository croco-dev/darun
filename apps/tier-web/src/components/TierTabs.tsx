import { cn, focusRingClassName } from '@darun/ui';
import Link from 'next/link';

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
                'relative -mb-px inline-flex min-h-11 items-center rounded-t-lg px-3 text-sm transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:scale-x-0 after:rounded-full after:bg-foreground after:transition-transform motion-reduce:transition-none motion-reduce:after:transition-none',
                focusRingClassName,
                isActive
                  ? 'font-semibold text-foreground after:scale-x-100'
                  : 'text-muted-foreground hover:text-foreground'
              )}
              aria-current={isActive ? 'page' : undefined}
            >
              {tier.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
