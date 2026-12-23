'use client';

import { AnalyticsEvents, track, type ProductAttributionSource } from '@darun/analytics-client';
import { Button, Check, cn, Plus } from '@darun/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { MAX_COMPARE_ITEMS, useCompareList, writeCompareList } from './compareList';

type CompareButtonProps = {
  slug: string;
  /** Names the service in the accessible name where several add buttons share one screen. */
  name?: string;
  source?: ProductAttributionSource;
  className?: string;
};

// Adds the service to the shared list. Opening the comparison is left to the compare tray.
export const CompareButton = ({ slug, name, source = 'direct', className }: CompareButtonProps) => {
  const t = useTranslations('ProductDetail.compareButton');
  const compareList = useCompareList();
  const [notice, setNotice] = useState<'limit' | 'storageError' | null>(null);
  const isAdded = compareList.includes(slug);

  const handleClick = () => {
    if (!isAdded && compareList.length >= MAX_COMPARE_ITEMS) {
      setNotice('limit');
      return;
    }
    const nextList = isAdded ? compareList.filter(item => item !== slug) : [...compareList, slug];
    try {
      writeCompareList(nextList);
    } catch {
      setNotice('storageError');
      return;
    }
    setNotice(null);
    track(AnalyticsEvents.COMPARE_CTA_CLICKED, {
      productSlug: slug,
      action: isAdded ? 'remove' : 'add',
      source,
      compareCount: nextList.length,
    });
  };

  return (
    <div className={cn('flex flex-col items-start gap-2', className)}>
      <Button
        variant="shadow"
        color="secondary"
        size="md"
        onClick={handleClick}
        data-testid="compare-button"
        aria-label={name ? t(isAdded ? 'addedNamed' : 'addNamed', { name }) : isAdded ? t('addedLabel') : undefined}
        className={cn('h-10 w-full gap-1.5 px-3.5 sm:h-11 sm:px-4', isAdded && 'border-foreground bg-muted')}
      >
        {isAdded ? (
          <Check size={16} className="shrink-0 stroke-[2.25]" aria-hidden="true" />
        ) : (
          <Plus size={16} className="shrink-0 stroke-[2.25] text-muted-foreground" aria-hidden="true" />
        )}
        <span className="whitespace-nowrap">{t(isAdded ? 'added' : 'add')}</span>
      </Button>
      {notice && (
        <p role="status" className="max-w-xs text-sm text-muted-foreground">
          {t(notice)}
        </p>
      )}
    </div>
  );
};
