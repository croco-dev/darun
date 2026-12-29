import { Button, ContentArea, PageHeading } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import { normalizeLocale } from '../../lib/seo/url';

export async function generateMetadata(): Promise<Metadata> {
  const locale = normalizeLocale(await getLocale());
  return {
    title: locale === 'en' ? 'Page Not Found - Darun' : '페이지를 찾을 수 없습니다 - 다른',
    // Fields left out would keep the home description and preview from the layout.
    description: null,
    openGraph: null,
    twitter: null,
  };
}

export default async function NotFound() {
  const locale = normalizeLocale(await getLocale());
  const [t, common] = await Promise.all([
    getTranslations({ locale, namespace: 'NotFound' }),
    getTranslations({ locale, namespace: 'Common' }),
  ]);

  return (
    <Layout>
      <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col justify-center">
        <ContentArea className="flex items-center justify-center py-16 md:py-24">
          <div className="flex w-full max-w-lg flex-col items-start gap-6">
            <PageHeading size="sm" title={t('title')} subtitle={t('description')} />

            <div className="flex flex-wrap items-center gap-3">
              <Button as={Link} href="/" variant="shadow" color="primary" size="md">
                {common('goHome')}
              </Button>
              <Button as={Link} href="/ranking" variant="shadow" color="secondary" size="md">
                {t('ranking')}
              </Button>
            </div>
          </div>
        </ContentArea>
      </main>
    </Layout>
  );
}
