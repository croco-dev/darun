import { cn } from '@darun/ui';
import { useLocale } from 'next-intl';

type RankBadgeProps = {
  rank: number;
  size?: 'sm' | 'md';
};

const sizeStyles = {
  sm: 'min-w-5 text-sm',
  md: 'min-w-7 text-base',
} as const;

export const RankBadge = ({ rank, size = 'sm' }: RankBadgeProps) => {
  const locale = useLocale();
  return (
    <span
      role="img"
      aria-label={locale === 'en' ? `Rank ${rank}` : `${rank}위`}
      className={cn(
        'shrink-0 select-none text-right font-semibold tabular-nums',
        sizeStyles[size],
        rank <= 3 ? 'text-foreground' : 'text-muted-foreground'
      )}
    >
      {rank}
    </span>
  );
};
