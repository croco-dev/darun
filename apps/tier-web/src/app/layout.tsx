import { Header } from '@/components/Header';
import { TIER_CRITERIA_URL } from '@/utils/tier';
import { ContentArea, focusRingClassName, ToastProvider } from '@darun/ui';
import { Link } from '@darun/utils-router';
import type { Metadata } from 'next';
import './globals.css';
import localFont from 'next/font/local';
import { TierAnalytics } from './TierAnalytics';

const pretendardFont = localFont({
  src: '../../../../node_modules/@croco/utils-next-font-pretendard/PretendardVariable.woff2',
  display: 'swap',
  weight: '45 920',
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://tier.darun.io';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: '다른티어 - iOS 26 Liquid Glass 대응 앱 분류 서비스',
    template: '%s | 다른티어',
  },
  description:
    'iOS 26의 Liquid Glass를 대응하는 앱들을 티어별로 분류합니다. 1티어부터 3티어까지, Croco 팀이 직접 앱스토어의 앱들을 평가하고 분류합니다.',
  keywords: [
    'iOS 26',
    'Liquid Glass',
    '앱 티어',
    '앱 분류',
    '앱스토어',
    '다른티어',
    'Croco',
    'iOS',
    'app ranking',
    'App Store',
  ],
  authors: [{ name: 'Croco 팀' }],
  creator: 'Croco 팀',
  publisher: '다른티어',
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  openGraph: {
    type: 'website',
    locale: 'ko_KR',
    url: siteUrl,
    title: '다른티어 - iOS 26 Liquid Glass 대응 앱 분류 서비스',
    description: 'iOS 26의 Liquid Glass를 대응하는 앱들을 티어별로 분류합니다. Croco 팀이 직접 평가하고 분류합니다.',
    siteName: '다른티어',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: '다른티어 - iOS 26 Liquid Glass 대응 앱 분류',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: '다른티어 - iOS 26 Liquid Glass 대응 앱 분류 서비스',
    description: 'iOS 26의 Liquid Glass를 대응하는 앱들을 티어별로 분류합니다. Croco 팀이 직접 평가합니다.',
    images: ['/og-image.png'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  verification: {},
};

const footerLinks = [
  { label: '랭킹', href: '/' },
  { label: '전체 앱', href: '/apps' },
  { label: '새로운 앱', href: '/new' },
  { label: '티어 변경', href: '/changes' },
  { label: '평가 기준', href: TIER_CRITERIA_URL, external: true },
];

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <head>
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
        <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />
      </head>
      <body className={`${pretendardFont.className} min-h-screen bg-background text-foreground antialiased`}>
        <ToastProvider>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-md focus:ring-2 focus:ring-ring/60"
          >
            본문으로 건너뛰기
          </a>
          <div className="flex min-h-screen flex-col">
            <Header />
            <main id="main-content" tabIndex={-1} className="flex-1 pb-12 focus:outline-none">
              {children}
            </main>
            <footer className="border-t border-border bg-background">
              <ContentArea
                as="div"
                className="flex flex-col gap-3 py-6 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between"
              >
                <p>iOS 26 대응 앱을 티어별로 정리합니다. 티어는 공식 인증이 아닌 참고 정보입니다.</p>
                <nav aria-label="바닥글" className="-mx-2 flex flex-wrap items-center">
                  {footerLinks.map(link => (
                    <Link
                      key={link.href}
                      href={link.href}
                      target={link.external ? '_blank' : undefined}
                      rel={link.external ? 'noopener noreferrer' : undefined}
                      className={`inline-flex min-h-10 items-center rounded-lg px-2 hover:text-foreground ${focusRingClassName}`}
                    >
                      {link.label}
                    </Link>
                  ))}
                </nav>
              </ContentArea>
            </footer>
          </div>
        </ToastProvider>
        <TierAnalytics />
      </body>
    </html>
  );
}
