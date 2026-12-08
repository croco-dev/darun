import { cn } from '@darun/ui';
import { useLocale } from 'next-intl';
import type { FC } from 'react';

type VoteCountBadgeProps = {
  count: number | null;
  className?: string;
};

// Read-only count rendered as plain text so it is not mistaken for the vote button on the product page.
export const VoteCountBadge: FC<VoteCountBadgeProps> = ({ count, className }) => {
  const locale = useLocale();
  const en = locale === 'en';

  const formattedCount = count === null ? '—' : count.toLocaleString(locale);
  const label =
    count === null
      ? en
        ? 'Vote count unknown'
        : '추천 수 알 수 없음'
      : en
        ? `${formattedCount} ${count === 1 ? 'upvote' : 'upvotes'}`
        : `추천 ${formattedCount}`;
  const visibleText = en ? `${formattedCount} ${count === 1 ? 'upvote' : 'upvotes'}` : `추천 ${formattedCount}`;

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
