'use client';

import { AnalyticsEvents, track } from '@darun/analytics-client';
import { ArrowRight, buttonVariants, cn } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { compareProductHref } from '../../utils/compareProductHref';
import { getCompareListSnapshot, markOpeningComparison } from './compareList';

type CompareWithLinkProps = {
  currentSlug: string;
  target: { slug: string; name: string };
};

// Alternative cards compare the target directly with the product being viewed instead of filling the shared list.
export const CompareWithLink = ({ currentSlug, target }: CompareWithLinkProps) => {
  const locale = useLocale();
  const t = useTranslations('ProductDetail.compareButton');
  const href = compareProductHref(locale, currentSlug, target.slug);

  // One added service waits for a partner, and an alternative compared with it is that partner. Any other selection is
  // meant for a different comparison and stays.
  const spendSelection = () => {
    const selection = getCompareListSnapshot();
    if (selection.length === 1 && selection[0] === currentSlug) markOpeningComparison(href, selection);
  };

  return (
    <Link
      href={href}
      data-testid="compare-with-link"
      aria-label={t('compareWithLabel', { name: target.name })}
      className={cn(
        buttonVariants({ variant: 'shadow', color: 'secondary' }),
        'relative z-10 h-10 gap-1.5 whitespace-nowrap'
      )}
      onClick={() =>
        track(AnalyticsEvents.COMPARE_CTA_CLICKED, {
          // Same meaning as the related-card CompareButton: productSlug is the alternative whose card was clicked.
          productSlug: target.slug,
          action: 'navigate',
          source: 'related',
          compareCount: 2,
          targetSlug: currentSlug,
        })
      }
      onNavigate={spendSelection}
    >
      {t('compareWith')}
      <ArrowRight size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
    </Link>
  );
};
