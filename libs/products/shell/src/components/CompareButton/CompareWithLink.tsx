'use client';

import { AnalyticsEvents, track } from '@darun/analytics-client';
import { ArrowRight, Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';

type CompareWithLinkProps = {
  currentSlug: string;
  target: { slug: string; name: string };
};

// Alternative cards compare the target directly with the product being viewed instead of filling the shared list.
export const CompareWithLink = ({ currentSlug, target }: CompareWithLinkProps) => {
  const locale = useLocale();
  const t = useTranslations('ProductDetail.compareButton');

  return (
    <Button
      as={Link}
      href={`/${locale}/compare/${encodeURIComponent(currentSlug)}/${encodeURIComponent(target.slug)}`}
      variant="shadow"
      color="secondary"
      size="md"
      data-testid="compare-with-link"
      aria-label={t('compareWithLabel', { name: target.name })}
      className="relative z-10 h-10 gap-1.5 whitespace-nowrap sm:h-11"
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
    >
      {t('compareWith')}
      <ArrowRight size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
    </Button>
  );
};
