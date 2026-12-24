'use client';

import { getHighResImage } from '@/utils/image';
import { saveListReturn } from '@/utils/list-return';
import { getTierLabel, type TierValue } from '@/utils/tier';
import { focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { AppIcon } from './AppIcon';

const addedDateFormat = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Seoul',
});

/**
 * `apps.created_at` is a timestamp without time zone written in UTC, so a value without an offset is read as UTC.
 * Dates are shown in Korean time so an app added after midnight KST is not shown on the previous day.
 */
export function formatAddedDate(value: string): string | null {
  const hasOffset = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(value);
  const date = new Date(hasOffset ? value : `${value}Z`);
  // An unreadable value hides the date instead of failing the whole list.
  return Number.isNaN(date.getTime()) ? null : addedDateFormat.format(date);
}

interface AppCardProps {
  id: string;
  name: string;
  description: string | null;
  iconUrl: string | null;
  tier: TierValue;
  /** Off in a single-tier list, where every card would repeat the selected tab. */
  showTier?: boolean;
  addedAt?: string | null;
}

export function AppCard({ id, name, description, iconUrl, tier, showTier = true, addedAt }: AppCardProps) {
  const cleanDescription = description?.replace(/\s+/g, ' ').trim();
  const addedDate = addedAt ? formatAddedDate(addedAt) : null;
  const tierLabel = getTierLabel(tier);

  return (
    <Link
      href={`/apps/${id}`}
      onClick={() => saveListReturn(id, `${window.location.pathname}${window.location.search}`)}
      className={`flex h-full min-w-0 items-center gap-3 rounded-card border border-border bg-background p-4 transition-colors hover:border-border-strong hover:bg-muted/40 motion-reduce:transition-none ${focusRingClassName}`}
    >
      <AppIcon src={iconUrl ? getHighResImage(iconUrl, 120) : null} name={name} lazy />

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="truncate text-base font-semibold text-foreground">{name}</h2>
          {showTier && <span className="hidden shrink-0 text-sm text-muted-foreground sm:inline">{tierLabel}</span>}
        </div>
        <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">
          {cleanDescription || '설명이 아직 등록되지 않았습니다.'}
        </p>
        {showTier && <p className="mt-1 text-xs text-muted-foreground sm:hidden">{tierLabel}</p>}
        {addedAt && addedDate && (
          <p className="mt-1 text-xs text-muted-foreground">
            <time dateTime={addedAt}>{addedDate}</time> 추가
          </p>
        )}
      </div>
    </Link>
  );
}
