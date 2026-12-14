'use client';

import { ChevronRight, focusRingClassName, SectionHeader, SectionWrapper } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { MagazineArticleGrid, type MagazineGridArticle } from '../MagazineArticleGrid';

type MagazineFeatureSectionProps = {
  articles: readonly MagazineGridArticle[];
};

// The home page shows this section only while at least one article is public.
export const MagazineFeatureSection = ({ articles }: MagazineFeatureSectionProps) => {
  const t = useTranslations('home.magazine');
  const locale = useLocale();
  if (articles.length === 0) return null;

  return (
    <SectionWrapper background="white" spacing="md" className="border-t border-border">
      <div className="flex w-full flex-col gap-5 md:gap-6">
        <SectionHeader
          title={t('title')}
          moreLink={
            <Link
              href={`/${locale}/magazines`}
              className={`${focusRingClassName} group inline-flex min-h-11 items-center gap-1 rounded-lg px-2 -mr-2 text-sm font-semibold text-muted-foreground transition-colors duration-200 ease-out hover:text-foreground motion-reduce:transition-none`}
            >
              <span className="sr-only">{t('title')} </span>
              <span>{t('more')}</span>
              <ChevronRight size={16} aria-hidden="true" className="shrink-0" />
            </Link>
          }
        />
        <MagazineArticleGrid articles={articles} heading="h3" />
      </div>
    </SectionWrapper>
  );
};

export type { MagazineFeatureSectionProps };
