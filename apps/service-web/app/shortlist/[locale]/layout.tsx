import '../../globals.css';
import { NextIntlClientProvider, hasLocale } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { routing } from '../../../i18n/routing';
import { NO_INDEX_ROBOTS } from '../../../lib/seo/indexability';

export const metadata = { robots: NO_INDEX_ROBOTS, referrer: 'no-referrer' };

// 공유 권한이 담긴 주소를 광고나 분석 스크립트가 읽지 않도록 별도 문서로 연다.
export default async function ShortlistLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const { Shortlist } = await getMessages();
  return (
    <html lang={locale}>
      <head>
        <style>{'@view-transition { navigation: auto; }'}</style>
      </head>
      <body className="bg-background text-foreground antialiased">
        <NextIntlClientProvider locale={locale} messages={{ Shortlist }}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
