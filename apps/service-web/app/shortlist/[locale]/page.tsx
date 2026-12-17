import { getTranslations } from 'next-intl/server';
import { Shortlist } from './Shortlist';

export default async function ShortlistPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ first?: string; second?: string }>;
}) {
  const { locale } = await params;
  const { first, second } = await searchParams;
  const t = await getTranslations({ locale, namespace: 'Shortlist' });
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-5 py-8 sm:py-14 [overflow-wrap:anywhere]">
      <title>{t('title')}</title>
      <a className="w-fit text-sm font-semibold" href={`/${locale}`}>
        Darun
      </a>
      <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
      <Shortlist first={first} second={second} />
    </main>
  );
}
