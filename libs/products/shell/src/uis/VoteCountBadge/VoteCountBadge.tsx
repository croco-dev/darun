import { cn } from '@darun/ui';
import { useTranslations } from 'next-intl';
import type { FC } from 'react';

type VoteCountBadgeProps = {
  count: number | null;
  className?: string;
};

// Read-only count rendered as plain text so it is not mistaken for the vote button on the product page.
export const VoteCountBadge: FC<VoteCountBadgeProps> = ({ count, className }) => {
  const t = useTranslations('ProductDetail.voteCount');
  const visibleText = count === null ? '—' : t('label', { count });
  const label = count === null ? t('unknown') : visibleText;

  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex shrink-0 select-none items-center whitespace-nowrap text-xs font-medium tabular-nums text-muted-foreground',
        className
      )}
    >
      {visibleText}
    </span>
  );
};
