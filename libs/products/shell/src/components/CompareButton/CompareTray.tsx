'use client';

import { useQuery } from '@apollo/client/react';
import { AnalyticsEvents, track } from '@darun/analytics-client';
import { ProductBySlugOnProductInformationDocument } from '@darun/provider-graphql';
import {
  Button,
  buttonVariants,
  cn,
  focusAdjacentItem,
  focusRingClassName,
  LogoImage,
  Plus,
  useBottomDockLayer,
  X,
} from '@darun/ui';
import { Link, usePathname } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { compareProductHref } from '../../utils/compareProductHref';
import { markOpeningComparison, MAX_COMPARE_ITEMS, useCompareList, writeCompareList } from './compareList';

const emptySlotClassName =
  'flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl border border-dashed border-border-strong px-2 text-sm font-medium';

type CompareTrayProps = {
  /** Fragment the comparison opens at, such as the feature row the person was browsing. */
  compareHash?: string;
};

// The one place a comparison opens from: every add-to-compare control fills this tray.
export const CompareTray = ({ compareHash }: CompareTrayProps) => {
  const compareList = useCompareList();
  if (compareList.length === 0) return null;
  return <CompareTrayBar compareList={compareList} compareHash={compareHash} />;
};

function CompareTrayBar({ compareList, compareHash }: { compareList: readonly string[]; compareHash?: string }) {
  const locale = useLocale();
  const t = useTranslations('ProductDetail.compareTray');
  const tButton = useTranslations('ProductDetail.compareButton');
  const dockRef = useBottomDockLayer<HTMLDivElement>('tray');
  const [writeFailed, setWriteFailed] = useState(false);
  const [first, second] = compareList;
  // The first service's own alternatives are the most likely partner; on that page the cards already compare directly.
  const alternativesHref = `/${locale}/products/${encodeURIComponent(first)}/alternatives`;
  const onAlternatives = usePathname() === alternativesHref;

  const write = (list: readonly string[]) => {
    try {
      writeCompareList(list);
      setWriteFailed(false);
    } catch {
      // The tray stays as it was and says why, so the person can try again.
      setWriteFailed(true);
    }
  };

  const comparisonPath = second && compareProductHref(locale, first, second);
  const trackComparison = () =>
    track(AnalyticsEvents.COMPARE_CTA_CLICKED, {
      productSlug: first,
      action: 'navigate',
      source: 'direct',
      compareCount: MAX_COMPARE_ITEMS,
      targetSlug: second,
    });

  return (
    <div
      ref={dockRef}
      data-testid="compare-tray"
      className="pointer-events-none fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom,1rem))] z-30 flex justify-center"
    >
      <aside
        aria-label={t('label')}
        className="pointer-events-auto flex w-full max-w-lg flex-col gap-2 rounded-card-lg border border-border-strong bg-background p-2 shadow-elevated"
      >
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
          <ul className="grid min-w-0 flex-1 grid-cols-2 gap-2">
            {compareList.map(slug => (
              <CompareTraySlot
                key={slug}
                slug={slug}
                onRemove={() => write(compareList.filter(item => item !== slug))}
              />
            ))}
            {!second && (
              <li data-testid="compare-tray-empty-slot" className="min-w-0">
                {onAlternatives ? (
                  <span className={cn(emptySlotClassName, 'text-muted-foreground')}>{t('emptySlot')}</span>
                ) : (
                  <Link
                    href={alternativesHref}
                    className={cn(
                      emptySlotClassName,
                      focusRingClassName,
                      'text-foreground transition-colors hover:border-foreground hover:bg-muted motion-reduce:transition-none'
                    )}
                  >
                    <Plus size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
                    <span className="truncate">{t('pickAlternative')}</span>
                  </Link>
                )}
              </li>
            )}
          </ul>
          {comparisonPath && (
            <Link
              href={`${comparisonPath}${compareHash ?? ''}`}
              prefetch={false}
              onClick={trackComparison}
              // Opening the comparison uses up the selection, so the next comparison starts from an empty tray.
              onNavigate={() => markOpeningComparison(comparisonPath, compareList)}
              className={buttonVariants({ className: 'h-11 w-full shrink-0 px-4 sm:w-auto' })}
            >
              {t('compare')}
            </Link>
          )}
        </div>
        {writeFailed && (
          <p role="status" className="px-1 text-xs text-destructive">
            {tButton('storageError')}
          </p>
        )}
      </aside>
    </div>
  );
}

function CompareTraySlot({ slug, onRemove }: { slug: string; onRemove: () => void }) {
  const locale = useLocale();
  const t = useTranslations('ProductDetail.compareTray');
  // Every page starts a new client, so the last answer keeps the name on screen until the next one arrives.
  const [lastProduct, setLastProduct] = useState<{ name: string; logoUrl: string } | null>(null);
  const { data } = useQuery(ProductBySlugOnProductInformationDocument, {
    variables: { slug, locale },
    fetchPolicy: 'cache-first',
  });
  // A service that is no longer public answers null and shows only its address name, so it can still be removed.
  const product = data ? data.productBySlug : lastProduct;
  if (product?.name !== lastProduct?.name || product?.logoUrl !== lastProduct?.logoUrl) {
    setLastProduct(product ? { name: product.name, logoUrl: product.logoUrl } : null);
  }
  const name = product?.name ?? slug;

  return (
    <li className="flex h-11 min-w-0 items-center gap-2 rounded-xl border border-border bg-muted py-1 pr-1 pl-2">
      <LogoImage
        src={product?.logoUrl ?? undefined}
        fallbackSrc="/images/default-product-icon.svg"
        alt=""
        aria-hidden="true"
        width={24}
        height={24}
        className="h-6 w-6 shrink-0 rounded-md border border-border bg-background object-contain"
      />
      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{name}</span>
      <Button
        type="button"
        variant="text"
        size="sm"
        onClick={event => {
          focusAdjacentItem(event.currentTarget);
          onRemove();
        }}
        aria-label={t('remove', { name })}
        title={t('remove', { name })}
        className="h-9 w-9 shrink-0 p-0"
      >
        <X size={16} aria-hidden="true" />
      </Button>
    </li>
  );
}
