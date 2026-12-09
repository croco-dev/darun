'use client';

import { EmptyState } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { ProductSectionId } from './ProductSectionContent';

const SECTION_ORDER: readonly ProductSectionId[] = [
  'description',
  'screenshot',
  'features',
  'alternatives',
  'company-info',
];

type MissingSectionsContextValue = {
  missing: ReadonlySet<ProductSectionId>;
  report: (id: ProductSectionId) => void;
};

const MissingSectionsContext = createContext<MissingSectionsContextValue | null>(null);

export function ProductMissingSectionsProvider({ children }: { children: ReactNode }) {
  const [missing, setMissing] = useState<ReadonlySet<ProductSectionId>>(new Set());
  const report = (id: ProductSectionId) =>
    setMissing(previous => (previous.has(id) ? previous : new Set(previous).add(id)));

  return <MissingSectionsContext value={{ missing, report }}>{children}</MissingSectionsContext>;
}

// Empty sections are removed from the page and its table of contents; the provider collects them for one notice.
export function useReportMissingSection(id: ProductSectionId, isMissing: boolean) {
  const context = useContext(MissingSectionsContext);
  const report = context?.report;
  useEffect(() => {
    if (isMissing) report?.(id);
  }, [id, isMissing, report]);
}

export function ProductMissingSectionsNotice() {
  const context = useContext(MissingSectionsContext);
  const t = useTranslations('ProductDetail');
  const tAlternative = useTranslations('Alternative');
  const locale = useLocale();
  const sectionTitles: Record<ProductSectionId, string> = {
    description: t('description.title'),
    screenshot: t('photo.title'),
    features: t('feature.title'),
    alternatives: tAlternative('section.title'),
    'company-info': t('company.title'),
  };
  const missing = SECTION_ORDER.filter(id => context?.missing.has(id));
  if (missing.length === 0) return null;

  return (
    <EmptyState
      size="inline"
      title={`${t('missing.title')}: ${missing.map(id => sectionTitles[id]).join(' · ')}`}
      action={
        missing.includes('alternatives') && (
          <Link
            href={`/${locale}/search/product`}
            className="text-sm font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
          >
            {tAlternative('empty.button')}
          </Link>
        )
      }
      className="border-t border-border pt-6"
    />
  );
}
