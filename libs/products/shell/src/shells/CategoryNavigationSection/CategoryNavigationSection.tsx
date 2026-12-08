'use client';

import { gql } from '@apollo/client';
import { useSuspenseQuery } from '@apollo/client/react';
import { AnalyticsEvents, track } from '@darun/analytics-client';
import { ChevronRight, EmptyState, SectionHeader, SectionWrapper } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { ProductSectionContent } from '../../components/ProductSectionContent';

const CATEGORIES_QUERY = gql`
  query CategoriesOnCategoryNavigationSection($first: Int!, $locale: String!) {
    categories(first: $first, locale: $locale) {
      id
      slug
      labelKo
      labelEn
    }
  }
`;

type Category = { id: string; slug: string; labelKo: string; labelEn: string };
type CategoriesQueryResult = { categories?: Category[] | null };

export const CATEGORY_ICONS: Record<string, string> = {
  'developer-tools': '💻',
  development: '💻',
  'health-fitness': '💪',
  health: '💪',
  fitness: '💪',
  games: '🎮',
  game: '🎮',
  education: '📚',
  reference: '📖',
  finance: '💳',
  navigation: '🧭',
  news: '📰',
  lifestyle: '🪴',
  business: '💼',
  'photo-video': '📸',
  photo: '📸',
  video: '🎬',
  productivity: '⚡️',
  'social-networking': '💬',
  social: '💬',
  collaboration: '💬',
  communication: '💬',
  cloud: '☁️',
  commerce: '🛍️',
  audio: '🎵',
  recruiting: '👥',
  shopping: '🛍️',
  entertainment: '🍿',
  utilities: '🛠️',
  utility: '🛠️',
  'food-drink': '☕️',
  food: '☕️',
  ai: '🤖',
  design: '🎨',
  marketing: '📈',
  analytics: '📊',
  security: '🔒',
  writing: '✍️',
};

export function getCategoryIcon(slug: string): string {
  const normalized = slug.toLowerCase();
  for (const [key, icon] of Object.entries(CATEGORY_ICONS)) {
    if (normalized.includes(key)) return icon;
  }
  return '✨';
}

export const CategoryNavigationSection = () => {
  const t = useTranslations();
  const locale = useLocale();
  const { data, error, refetch } = useSuspenseQuery<CategoriesQueryResult>(CATEGORIES_QUERY, {
    variables: { first: 8, locale },
    fetchPolicy: 'network-only',
    errorPolicy: 'all',
  });

  const categories = (data?.categories ?? []).slice(0, 8);

  return (
    <SectionWrapper background="white" spacing="sm">
      <div className="flex w-full flex-col gap-5 md:gap-6">
        <SectionHeader
          title={t('home.category.title')}
          subtitle={t('home.category.description')}
          moreLink={
            <Link
              href={`/${locale}/categories`}
              className="group inline-flex min-h-11 items-center gap-1 rounded-lg px-2 -mr-2 text-sm font-semibold text-foreground transition-colors duration-200 ease-out hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/70 focus-visible:ring-offset-2 motion-reduce:transition-none"
            >
              <span>{t('home.category.more')}</span>
              <ChevronRight
                size={16}
                aria-hidden="true"
                className="shrink-0 transition-transform duration-200 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none"
              />
            </Link>
          }
        />
        <ProductSectionContent error={error} refetch={refetch}>
          {categories.length > 0 ? (
            <div role="group" aria-label={t('home.category.title')} className="flex flex-wrap gap-2.5 md:gap-3">
              {categories.map(category => (
                <Link
                  key={category.id}
                  href={`/${locale}/categories/${encodeURIComponent(category.slug)}`}
                  onClick={() =>
                    track(AnalyticsEvents.CATEGORY_CHIP_CLICKED, {
                      categorySlug: category.slug,
                      source: 'home-bar',
                    })
                  }
                  className="group inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground shadow-button transition-all duration-150 ease-out active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none hover:border-dark-300 hover:bg-surface-100 hover:text-dark-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 sm:px-5 sm:py-2.5"
                >
                  <span
                    aria-hidden="true"
                    className="shrink-0 text-base leading-none transition-transform duration-200 group-hover:scale-110 motion-reduce:transform-none"
                  >
                    {getCategoryIcon(category.slug)}
                  </span>
                  <span className="[overflow-wrap:anywhere]">
                    {locale === 'ko' ? category.labelKo : category.labelEn}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-card-lg border border-dashed border-border bg-muted/50">
              <EmptyState
                size="sm"
                titleAs="p"
                icon={<span aria-hidden="true">🪴</span>}
                title={t('home.category.empty')}
              />
            </div>
          )}
        </ProductSectionContent>
      </div>
    </SectionWrapper>
  );
};
