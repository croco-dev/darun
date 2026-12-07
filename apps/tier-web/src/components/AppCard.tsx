import { getHighResImage } from '@/utils/image';
import { getTierLabel } from '@/utils/tier';
import { focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { AppIcon } from './AppIcon';

interface AppCardProps {
  id: string;
  name: string;
  description: string | null;
  iconUrl: string | null;
  tier: number | null;
  /** Off in a single-tier list, where every card would repeat the selected tab. */
  showTier?: boolean;
}

export function AppCard({ id, name, description, iconUrl, tier, showTier = true }: AppCardProps) {
  const cleanDescription = description?.replace(/\s+/g, ' ').trim();

  return (
    <Link
      href={`/apps/${id}`}
      aria-label={`${name} 상세 보기`}
      className={`flex h-full min-w-0 items-center gap-3 rounded-card border border-border bg-background p-4 transition-colors hover:border-border-strong hover:bg-muted/40 motion-reduce:transition-none ${focusRingClassName}`}
    >
      <AppIcon src={iconUrl ? getHighResImage(iconUrl, 120) : null} name={name} lazy />

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="truncate text-base font-semibold text-foreground">{name}</h2>
          {showTier && <span className="shrink-0 text-sm text-muted-foreground">{getTierLabel(tier)}</span>}
        </div>
        <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">
          {cleanDescription || '설명이 아직 등록되지 않았습니다.'}
        </p>
      </div>
    </Link>
  );
}
