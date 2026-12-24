import { RankingPage } from '@darun/pages-shell';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { buildShareMetadata } from '../../../../lib/seo/metadata';
import { buildAlternates, normalizeLocale } from '../../../../lib/seo/url';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'Ranking.recent' });
  const title = t('title');
  const description = t('description');
  const alternates = buildAlternates({ locale, pathname: '/ranking/recent', includeMarkdownAlternate: true });
  return {
    title,
    description,
    alternates,
    ...buildShareMetadata({ locale, title, description, url: alternates.canonical }),
  };
}

export default function RecentRankingPage() {
  return <RankingPage recent />;
}
