import { Breadcrumb, ContentArea, ExternalLink, focusRingClassName, PageHeading } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { JsonLd } from '../../../lib/seo/json-ld';
import { getOgLocale, getSiteName } from '../../../lib/seo/metadata';
import { absolutePublicUrl, buildAlternates, normalizeLocale } from '../../../lib/seo/url';

type Props = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const currentLocale = normalizeLocale(locale);
  const isKo = currentLocale === 'ko';

  const title = isKo ? '소개 및 편집 방침 - 다른' : 'About and Editorial Policy - Darun';
  const description = isKo
    ? '다른(darun)의 서비스 목적, 편집 원칙, 데이터 투명성 및 운영 방침을 안내합니다.'
    : 'Learn about Darun, our editorial curation policy, data transparency, and platform values.';

  const alternates = buildAlternates({
    locale: currentLocale,
    pathname: '/about',
    includeMarkdownAlternate: true,
  });

  return {
    title,
    description,
    alternates,
    openGraph: {
      title,
      description,
      url: alternates.canonical,
      siteName: getSiteName(currentLocale),
      locale: getOgLocale(currentLocale),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

const SECTION_IDS = ['platform', 'architecture', 'neutrality', 'sources'] as const;

export default async function AboutPage({ params }: Props) {
  const { locale } = await params;
  const currentLocale = normalizeLocale(locale);
  const isKo = currentLocale === 'ko';
  const [t, common] = await Promise.all([
    getTranslations({ locale: currentLocale, namespace: 'About' }),
    getTranslations({ locale: currentLocale, namespace: 'Common' }),
  ]);

  const canonicalUrl = absolutePublicUrl(currentLocale, '/about');
  const pageTitle = isKo ? '소개 및 편집 방침 - 다른' : 'About and Editorial Policy - Darun';
  const pageDescription = isKo
    ? '다른(darun)의 서비스 목적, 편집 원칙, 데이터 투명성 및 운영 방침을 안내합니다.'
    : 'Learn about Darun, our editorial curation policy, data transparency, and platform values.';

  const breadcrumbList = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: isKo ? '홈' : 'Home',
        item: absolutePublicUrl(currentLocale, '/'),
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: isKo ? '소개' : 'About',
        item: canonicalUrl,
      },
    ],
  };

  const aboutPageJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    name: pageTitle,
    description: pageDescription,
    url: canonicalUrl,
    publisher: {
      '@type': 'Organization',
      name: getSiteName(currentLocale),
      url: 'https://www.darun.io',
    },
  };

  return (
    <Layout>
      <JsonLd data={breadcrumbList} />
      <JsonLd data={aboutPageJsonLd} />
      <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col">
        <ContentArea className="flex flex-col gap-8 py-10 md:gap-10 md:py-16">
          <Breadcrumb
            data-testid="breadcrumb-about"
            locale={currentLocale}
            items={[
              { label: common('home'), href: `/${currentLocale}` },
              { label: t('breadcrumb'), ariaCurrent: 'page' },
            ]}
          />
          <PageHeading title={t('title')} subtitle={t('subtitle')} />

          <div className="flex max-w-3xl flex-col gap-10">
            {SECTION_IDS.map(id => (
              <section key={id} aria-labelledby={`about-${id}`} className="flex flex-col gap-3">
                <h2 id={`about-${id}`} className="text-xl font-bold tracking-tight text-foreground break-keep">
                  {t(`sections.${id}.title`)}
                </h2>
                <p className="text-base leading-relaxed text-foreground/85 break-keep">
                  {t(`sections.${id}.description`)}
                </p>
              </section>
            ))}

            <section aria-labelledby="about-contact" className="flex flex-col gap-3 border-t border-border pt-10">
              <h2 id="about-contact" className="text-xl font-bold tracking-tight text-foreground break-keep">
                {t('contact.title')}
              </h2>
              <p className="text-base leading-relaxed text-foreground/85 break-keep">{t('contact.description')}</p>
              <a
                href="https://forms.gle/nDPFKAYSuoGg2J3MA"
                target="_blank"
                rel="noopener noreferrer"
                aria-label={common('opensInNewTab', { label: t('contact.link') })}
                className={`${focusRingClassName} inline-flex w-fit items-center gap-1.5 rounded-md text-base font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground`}
              >
                {t('contact.link')}
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            </section>
          </div>
        </ContentArea>
      </main>
    </Layout>
  );
}
