'use client';

import { ArticleCard } from '@darun/magazines-feature';
import { Button, EmptyState, SectionHeader, SectionWrapper } from '@darun/ui';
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
      <SectionWrapper background="white" spacing="md" className="border-t border-border">
        <div className="flex w-full flex-col gap-5 md:gap-6">
          <SectionHeader title={t('home.magazine.title')} subtitle={t('home.magazine.description')} />
          <div data-testid="magazine-empty">
            <EmptyState
              size="inline"
              title={t('Magazine.empty.title')}
              description={t('Magazine.empty.description')}
              action={
                <Button as={Link} href={`/${locale}/ranking`} variant="contained" color="secondary" size="md">
                  {t('Magazine.empty.cta')}
                </Button>
              }
            />
          </div>
        </div>
      </SectionWrapper>
    );
  }

  return (
    <SectionWrapper background="white" spacing="md" className="border-t border-border">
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
