import { RankingPage } from '@darun/pages-shell';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { buildAlternates, normalizeLocale } from '../../../../lib/seo/url';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = normalizeLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'Ranking.recent' });
  return {
    title: t('title'),
    description: t('description'),
    alternates: buildAlternates({ locale, pathname: '/ranking/recent', includeMarkdownAlternate: true }),
  };
}

export default function RecentRankingPage() {
  return <RankingPage recent />;
}
