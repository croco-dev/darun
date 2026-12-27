'use client';

import { AnalyticsEvents, track, type ProductAttributionSource } from '@darun/analytics-client';
import { Button, Check, cn, Plus, useToast } from '@darun/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { getCompareListSnapshot, MAX_COMPARE_ITEMS, useCompareList, writeCompareList } from './compareList';

type CompareButtonProps = {
  slug: string;
  /** Names the service in the accessible name where several add buttons share one screen. */
  name?: string;
  source?: ProductAttributionSource;
  /** The short form for list cards and rows. Its notices are toasts, so the list keeps its shape. */
  compact?: boolean;
  className?: string;
};

// Adds the service to the shared list. Opening the comparison is left to the compare tray.
export const CompareButton = ({ slug, name, source = 'direct', compact = false, className }: CompareButtonProps) => {
  const t = useTranslations('ProductDetail.compareButton');
  const { addToast } = useToast();
  const [notice, setNotice] = useState<'limit' | 'storageError' | null>(null);
  const comparedSlugs = useCompareList();
  const isAdded = comparedSlugs.includes(slug);
  if (notice === 'limit' && comparedSlugs.length < MAX_COMPARE_ITEMS) setNotice(null);

  const showNotice = (reason: 'limit' | 'storageError') => {
    if (compact) addToast(t(reason), 'error');
    else setNotice(reason);
  };

  const updateCompareList = (formData: FormData) => {
    const intent = formData.get('intent') === 'remove' ? 'remove' : 'add';
    const compareList = getCompareListSnapshot();
    if ((intent === 'add') === compareList.includes(slug)) {
      setNotice(null);
      return;
    }
    if (intent === 'add' && compareList.length >= MAX_COMPARE_ITEMS) {
      showNotice('limit');
      return;
    }
    const nextList = intent === 'add' ? [...compareList, slug] : compareList.filter(item => item !== slug);
    try {
      writeCompareList(nextList);
    } catch {
      showNotice('storageError');
      return;
    }
    setNotice(null);
    track(AnalyticsEvents.COMPARE_CTA_CLICKED, {
      productSlug: slug,
      action: intent,
      source,
      compareCount: nextList.length,
    });
  };

  // React replays a form submitted before hydration, while a click handler would miss that press.
  return (
    <form action={updateCompareList} className={cn('flex flex-col items-start gap-2', className)}>
      <Button
        variant={compact ? 'text' : 'shadow'}
        color="secondary"
        size={compact ? 'sm' : 'md'}
        type="submit"
        name="intent"
        value={isAdded ? 'remove' : 'add'}
        data-testid="compare-button"
        aria-label={name ? t(isAdded ? 'addedNamed' : 'addNamed', { name }) : isAdded ? t('addedLabel') : undefined}
        className={cn(
          compact
            ? 'min-h-10 gap-1 px-2 text-muted-foreground hover:text-foreground pointer-fine:min-h-8'
            : 'h-10 w-full gap-1.5 px-3.5 sm:h-11 sm:px-4',
          isAdded && (compact ? 'bg-muted text-foreground' : 'border-foreground bg-muted')
        )}
      >
        {isAdded ? (
          <Check size={compact ? 14 : 16} className="shrink-0 stroke-[2.25]" aria-hidden="true" />
        ) : (
          <Plus size={compact ? 14 : 16} className="shrink-0 stroke-[2.25] text-muted-foreground" aria-hidden="true" />
        )}
        <span className="whitespace-nowrap">
          {t(compact ? (isAdded ? 'compactAdded' : 'compactAdd') : isAdded ? 'added' : 'add')}
        </span>
      </Button>
      {notice && (
        <p role="status" className="max-w-xs text-sm text-muted-foreground">
          {t(notice)}
        </p>
      )}
    </form>
  );
};
