import { Breadcrumb, ContentArea } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { Link } from '@darun/utils-router';
import { getTranslations } from 'next-intl/server';
import type { DiscontinuationNotice } from '../../../../lib/productDiscontinuationNotice';
import type { PublicLocale } from '../../../../lib/seo/url';

export async function DiscontinuationNoticePage({
  notice,
  locale,
}: {
  notice: DiscontinuationNotice;
  locale: PublicLocale;
}) {
  const [t, common] = await Promise.all([
    getTranslations({ locale, namespace: 'DiscontinuationNotice' }),
    getTranslations({ locale, namespace: 'Common' }),
  ]);
  return (
    <Layout>
      <main>
        <ContentArea className="flex flex-col items-start gap-6 py-6 sm:gap-8 sm:py-10">
          <Breadcrumb
            locale={locale}
            items={[
              { label: common('home'), href: `/${locale}` },
              { label: notice.name, ariaCurrent: 'page' },
            ]}
          />
          <header className="space-y-2">
            <p className="text-sm font-semibold text-muted-foreground">{t('label')}</p>
            <h1 className="text-3xl font-bold [overflow-wrap:anywhere]">{notice.name}</h1>
            <p>
              {t('endedOn')} <time dateTime={notice.endedOn}>{notice.endedOn}</time>
            </p>
          </header>
          <a className="font-semibold text-primary underline underline-offset-4" href={notice.officialUrl}>
            {t('officialNotice')}
          </a>
          <section aria-labelledby="notice-successor" className="space-y-2">
            <h2 id="notice-successor" className="text-lg font-semibold">
              {t('successor')}
            </h2>
            {notice.successor ? (
              <Link
                className="text-primary underline underline-offset-4 [overflow-wrap:anywhere]"
                href={`/${locale}/products/${encodeURIComponent(notice.successor.slug)}?from=discontinuation-notice`}
              >
                {notice.successor.name}
              </Link>
            ) : (
              <p className="text-muted-foreground">{t('unconfirmed')}</p>
            )}
          </section>
          {!!notice.alternatives.length && (
            <section aria-labelledby="notice-alternatives" className="space-y-2">
              <h2 id="notice-alternatives" className="text-lg font-semibold">
                {t('alternatives')}
              </h2>
              <ul className="space-y-2">
                {notice.alternatives.map(product => (
                  <li key={product.slug}>
                    <Link
                      className="text-primary underline underline-offset-4 [overflow-wrap:anywhere]"
                      href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=discontinuation-notice`}
                    >
                      {product.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </ContentArea>
      </main>
    </Layout>
  );
}
