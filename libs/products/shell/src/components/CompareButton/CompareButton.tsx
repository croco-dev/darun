'use client';

import { AnalyticsEvents, track, type ProductAttributionSource } from '@darun/analytics-client';
import { Button, Check, Plus } from '@darun/ui';
import { Link, useRouter } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState, useSyncExternalStore } from 'react';
import { compareProductHref } from '../../utils/compareProductHref';

const STORAGE_KEY = 'compare-products';
const MAX_COMPARE_ITEMS = 2;
const EMPTY_LIST: string[] = [];

let cachedRaw: string | null = null;
let cachedList: string[] = EMPTY_LIST;

export function subscribeCompareList(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener('compare-updated', callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener('compare-updated', callback);
  };
}

export function getCompareListSnapshot(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      if (raw) {
        const parsed = JSON.parse(raw);
        cachedList = Array.isArray(parsed) && parsed.every(item => typeof item === 'string') ? parsed : EMPTY_LIST;
      } else {
        cachedList = EMPTY_LIST;
      }
    }
    return cachedList;
  } catch {
    return EMPTY_LIST;
  }
}

export function getServerCompareListSnapshot(): string[] {
  return EMPTY_LIST;
}

export function writeCompareList(list: string[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  window.dispatchEvent(new Event('compare-updated'));
}

function clearCompareList() {
  try {
    writeCompareList([]);
  } catch {
    // Navigation still opens the comparison; a stale list is recoverable through the clear action.
  }
}

type CompareButtonProps = {
  slug: string;
  source?: ProductAttributionSource;
};

export const CompareButton = ({ slug, source }: CompareButtonProps) => {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations('ProductDetail.compareButton');
  const compareList = useSyncExternalStore(subscribeCompareList, getCompareListSnapshot, getServerCompareListSnapshot);
  const [notice, setNotice] = useState<'limit' | 'storage' | 'cleared' | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const isAdded = compareList.includes(slug);

  const handleClear = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([]));
    } catch {
      setNotice('storage');
      return;
    }
    setNotice('cleared');
    window.dispatchEvent(new Event('compare-updated'));
    containerRef.current?.querySelector('button')?.focus();
  };

  const handleClick = () => {
    let newList = [...compareList];

    if (isAdded) {
      newList = newList.filter(item => item !== slug);
    } else {
      if (newList.length >= MAX_COMPARE_ITEMS) {
        setNotice('limit');
        return;
      }
      newList.push(slug);
    }

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newList));
    } catch {
      setNotice('storage');
      return;
    }
    setNotice(null);
    window.dispatchEvent(new Event('compare-updated'));

    const effectiveSource = source ?? 'direct';

    if (isAdded) {
      track(AnalyticsEvents.COMPARE_CTA_CLICKED, {
        productSlug: slug,
        action: 'remove',
        source: effectiveSource,
        compareCount: newList.length,
      });
    } else if (newList.length === 2) {
      const targetSlug = newList.find(s => s !== slug)!;
      track(AnalyticsEvents.COMPARE_CTA_CLICKED, {
        productSlug: slug,
        action: 'navigate',
        source: effectiveSource,
        compareCount: 2,
        targetSlug,
      });
    } else {
      track(AnalyticsEvents.COMPARE_CTA_CLICKED, {
        productSlug: slug,
        action: 'add',
        source: effectiveSource,
        compareCount: newList.length,
      });
    }

    if (newList.length === 2) {
      // The selection is used up by opening the comparison, so the next comparison starts from an empty list.
      clearCompareList();
      router.push(compareProductHref(locale, newList[0], newList[1]));
    }
  };

  const buttonLabel = isAdded ? t('remove') : t('add');

  return (
    <div ref={containerRef} className="flex flex-col items-start gap-2">
      <Button
        variant="shadow"
        color={isAdded ? 'primary' : 'secondary'}
        size="md"
        onClick={handleClick}
        data-testid="compare-button"
        aria-label={buttonLabel}
        aria-pressed={isAdded}
        title={buttonLabel}
        className={`group h-10 sm:h-11 px-3.5 sm:px-4 transition-all duration-150 active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none ${
          isAdded
            ? 'border-dark-900 bg-dark-900 text-white shadow-button hover:border-dark-800 hover:bg-dark-800'
            : 'border-dark-150 bg-white text-dark-800 shadow-button hover:border-dark-300 hover:bg-surface-100 hover:text-dark-950 hover:shadow-button-hover'
        }`}
      >
        <div className="flex items-center gap-1.5">
          {isAdded ? (
            <Check size={16} className="text-current stroke-[2.25] shrink-0" aria-hidden="true" />
          ) : (
            <Plus
              size={16}
              className="text-dark-600 stroke-[2.25] shrink-0 transition-colors duration-200 group-hover:text-dark-900"
              aria-hidden="true"
            />
          )}
          <span className="select-none whitespace-nowrap text-sm font-semibold">{buttonLabel}</span>
        </div>
      </Button>
      {notice && (
        <p role="status" className="max-w-xs text-sm text-muted-foreground">
          {t(notice === 'storage' ? 'storageError' : notice)}{' '}
          {notice === 'limit' && compareList.length === 2 && (
            <Link className="underline" href={compareProductHref(locale, compareList[0], compareList[1])}>
              {t('viewCompare')}
            </Link>
          )}
        </p>
      )}
      {notice && compareList.length > 0 && (
        <Button variant="text" size="sm" onClick={handleClear}>
          {t('clear')}
        </Button>
      )}
    </div>
  );
};
