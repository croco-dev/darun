import '../globals.css';

import { notFound } from '@darun/utils-router';
import { Metadata } from 'next';
import { CookiesProvider } from 'next-client-cookies/server';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import localFont from 'next/font/local';
import { headers } from 'next/headers';
import { ReactNode } from 'react';
import { routing } from '../../i18n/routing';
import { buildRootLayoutMetadata } from '../../lib/seo/metadata';
import { normalizeLocale } from '../../lib/seo/url';
import { ClientRootProvider } from '../client';
import { requireCategory } from '../getCategory';
import { ServerRootProvider } from '../server';

const pretendardFont = localFont({
  src: '../../../../node_modules/@croco/utils-next-font-pretendard/PretendardVariable.woff2',
  display: 'swap',
  weight: '45 920',
});

type LayoutProps = {
  children: ReactNode;
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: LayoutProps): Promise<Metadata> {
  const { locale } = await params;
  const currentLocale = normalizeLocale(locale);
  return buildRootLayoutMetadata(currentLocale);
}

export function generateStaticParams() {
  return routing.locales.map(locale => ({ locale }));
}

export default async function RootLayout({ children, params }: LayoutProps) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const requestHeaders = await headers();
  const categorySlug = requestHeaders.get('x-darun-category-slug');
  if (categorySlug) {
    let slug: string;
    try {
      slug = decodeURIComponent(categorySlug);
    } catch {
      notFound();
    }
    await requireCategory(slug);
  }

  setRequestLocale(locale);
  const messages = await getMessages();
  const content = ServerRootProvider({
    children: <ClientRootProvider>{children}</ClientRootProvider>,
  });

  return (
    <html lang={locale}>
      <head>
        {/* From the external stylesheet, back and forward between documents abort with an uncaught error. */}
        <style>{'@view-transition { navigation: auto; }'}</style>
        <link rel="apple-touch-icon" sizes="180x180" href="/images/apple-touch-icon.png" />
        <link rel="icon" href="/images/favicon.svg" />
        <link rel="icon" type="image/png" sizes="32x32" href="/images/favicon-32x32.png" />
        <link rel="icon" type="image/png" sizes="16x16" href="/images/favicon-16x16.png" />
        <meta name="naver-site-verification" content="9df72f43242db6a7b1048dee830cef5b44e00a7a" />
      </head>
      <body
        className={`${pretendardFont.className} min-h-screen bg-background text-foreground antialiased selection:bg-brand-200 selection:text-foreground`}
      >
        <NextIntlClientProvider messages={messages}>
          <CookiesProvider>{content}</CookiesProvider>
        </NextIntlClientProvider>
        <script
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8177584316528588"
          crossOrigin="anonymous"
          async
        />
        <script src="https://analytics.ahrefs.com/analytics.js" async data-key="19qS6SoXo5c041VRvZmh7g" />
      </body>
    </html>
  );
}
