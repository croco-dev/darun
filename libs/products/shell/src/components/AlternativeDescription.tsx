'use client';

import { useTranslations } from 'next-intl';

export function AlternativeDescription({ reason, difference }: { reason: string | null; difference: string | null }) {
  const t = useTranslations('Alternative.list');
  if (!reason && !difference) return null;

  return (
    <dl className="flex w-full min-w-0 flex-col gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
      {reason && (
        <div>
          <dt className="font-semibold text-foreground">{t('reason')}</dt>
          <dd className="whitespace-pre-wrap break-words text-foreground">{reason}</dd>
        </div>
      )}
      {difference && (
        <div>
          <dt className="font-semibold text-foreground">{t('difference')}</dt>
          <dd className="whitespace-pre-wrap break-words text-foreground">{difference}</dd>
        </div>
      )}
    </dl>
  );
}
