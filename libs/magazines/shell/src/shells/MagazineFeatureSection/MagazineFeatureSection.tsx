'use client';

import { ArticleCard } from '@darun/magazines-feature';
import { Button, SectionHeader, SectionWrapper } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';

type MagazineFeatureArticle = {
  id: string;
  slug?: string;
  title: string;
  summary?: string;
  category?: string;
  author?: string;
  thumbnailImageUri?: string;
  publishedAt?: Date;
};

type MagazineFeatureSectionProps = {
  articles?: MagazineFeatureArticle[];
};

export const MagazineFeatureSection = ({ articles = [] }: MagazineFeatureSectionProps) => {
  const t = useTranslations();
  const locale = useLocale();

  if (articles.length === 0) {
    return (
      <SectionWrapper background="white" spacing="md" className="border-t border-dark-100/70">
        <div className="flex w-full flex-col gap-5 md:gap-6">
          <SectionHeader title={t('home.magazine.title')} subtitle={t('home.magazine.description')} />
          <div data-testid="magazine-empty" className="flex flex-col items-start gap-1">
            <p className="text-sm font-semibold text-foreground [word-break:keep-all]">{t('Magazine.empty.title')}</p>
            <p className="max-w-md text-sm text-muted-foreground [word-break:keep-all]">
              {t('Magazine.empty.description')}
            </p>
            <Link
              href={`/${locale}/ranking`}
              className="mt-3 inline-flex rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
            >
              <Button as="span" variant="shadow" color="primary">
                {t('Magazine.empty.cta')}
              </Button>
            </Link>
          </div>
        </div>
      </SectionWrapper>
    );
  }

  return (
    <SectionWrapper background="white" spacing="md" className="border-t border-dark-100/70">
      <div className="flex w-full flex-col gap-5 md:gap-6">
        <SectionHeader title={t('home.magazine.title')} subtitle={t('home.magazine.description')} />
        <div role="group" aria-label={t('home.magazine.title')} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {articles.slice(0, 3).map(article => (
            <div key={article.id} className="h-full">
              <ArticleCard
                href={`/${locale}/magazines/${encodeURIComponent(article.slug ?? article.id)}`}
                thumbnailImageUri={article.thumbnailImageUri}
                category={article.category}
                title={article.title}
                summary={article.summary}
                author={article.author}
                date={article.publishedAt}
                locale={locale}
              />
            </div>
          ))}
        </div>
      </div>
    </SectionWrapper>
  );
};

export type { MagazineFeatureArticle, MagazineFeatureSectionProps };
