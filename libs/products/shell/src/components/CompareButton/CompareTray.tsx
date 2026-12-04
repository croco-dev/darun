'use client';

import { useQuery } from '@apollo/client/react';
import { ProductBySlugOnProductUserActionDocument } from '@darun/provider-graphql';
import { Button, X } from '@darun/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useSyncExternalStore } from 'react';
import {
  getCompareListSnapshot,
  getServerCompareListSnapshot,
  subscribeCompareList,
  writeCompareList,
} from './CompareButton';

// With one product selected nothing else on the page shows the pending comparison, so this bar keeps it visible.
export const CompareTray = () => {
  const compareList = useSyncExternalStore(subscribeCompareList, getCompareListSnapshot, getServerCompareListSnapshot);
  const [selectedSlug] = compareList;
  if (compareList.length !== 1 || !selectedSlug) return null;

  return <CompareTrayBar slug={selectedSlug} />;
};

function CompareTrayBar({ slug }: { slug: string }) {
  const locale = useLocale();
  const t = useTranslations('ProductDetail.compareTray');
  const { data } = useQuery(ProductBySlugOnProductUserActionDocument, {
    variables: { slug, locale },
    fetchPolicy: 'cache-first',
  });
  const name = data?.productBySlug?.name ?? slug;

  const clear = () => {
    try {
      writeCompareList([]);
    } catch {
      // Storage failures keep the bar so the person can try again.
    }
  };

  return (
    <aside
      aria-label={t('label')}
      className="fixed bottom-[max(1.5rem,env(safe-area-inset-bottom,1.5rem))] left-4 right-20 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-border-strong bg-background/95 py-2 pl-4 pr-2 shadow-elevated backdrop-blur-md sm:left-1/2 sm:right-auto sm:w-max sm:-translate-x-1/2"
    >
      <p className="min-w-0 flex-1 text-sm text-foreground">
        <span className="block truncate font-semibold">{t('selected', { name })}</span>
        <span className="block text-xs text-muted-foreground">{t('hint')}</span>
      </p>
      <Button
        type="button"
        variant="text"
        size="sm"
        onClick={clear}
        aria-label={t('clear')}
        title={t('clear')}
        className="h-10 w-10 shrink-0 p-0"
      >
        <X size={16} aria-hidden="true" />
      </Button>
    </aside>
  );
}
