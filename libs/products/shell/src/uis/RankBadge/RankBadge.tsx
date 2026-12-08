import { cn } from '@darun/ui';
import { useLocale } from 'next-intl';

type RankBadgeProps = {
  rank: number;
  size?: 'sm' | 'md';
};

const sizeStyles = {
  sm: 'h-6 min-w-6 px-2 text-xs rounded-lg',
  md: 'h-9 min-w-9 px-2 text-sm rounded-xl',
} as const;

export const RankBadge = ({ rank, size = 'sm' }: RankBadgeProps) => {
  const locale = useLocale();
  return (
    <span
      role="img"
      aria-label={locale === 'en' ? `Rank ${rank}` : `${rank}위`}
      className={cn(
        'flex shrink-0 select-none items-center justify-center border font-bold tracking-tight tabular-nums',
        sizeStyles[size],
        rank === 1 ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground'
      )}
    >
      {rank}
    </span>
  );
};
