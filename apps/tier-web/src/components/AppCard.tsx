import { getHighResImage } from '@/utils/image';
import { getTierChipColor, getTierLabel } from '@/utils/tier';
import { ChevronRight, Chip, focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { AppIcon } from './AppIcon';

interface AppCardProps {
  id: string;
  name: string;
  description: string | null;
  iconUrl: string | null;
  tier: number | null;
}

export function AppCard({ id, name, description, iconUrl, tier }: AppCardProps) {
  const cleanDescription = description?.replace(/\s+/g, ' ').trim();

  return (
    <Link
      href={`/apps/${id}`}
      aria-label={`${name} 상세 보기`}
      className={`group block h-full min-w-0 rounded-card ${focusRingClassName}`}
    >
      <article className="flex h-full items-center gap-3 rounded-card border border-border bg-background p-3 shadow-card transition-shadow group-hover:shadow-card-hover motion-reduce:transition-none sm:p-4">
        <AppIcon
          src={iconUrl ? getHighResImage(iconUrl, 120) : null}
          className="size-14 rounded-xl p-1.5 sm:size-16"
          lazy
        />

        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-2">
            <Chip color={getTierChipColor(tier)}>{getTierLabel(tier)}</Chip>
          </div>
          <h3 className="truncate text-base font-semibold tracking-tight text-foreground">{name}</h3>
          <p className="mt-1 line-clamp-1 text-sm leading-5 text-muted-foreground">
            {cleanDescription || '설명이 아직 등록되지 않았습니다.'}
          </p>
        </div>

        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
          aria-hidden="true"
        />
      </article>
    </Link>
  );
}
