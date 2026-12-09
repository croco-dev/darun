import { Button, ContentArea } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import { normalizeLocale } from '../../lib/seo/url';

export async function generateMetadata(): Promise<Metadata> {
  const locale = normalizeLocale(await getLocale());
  return {
    title: locale === 'en' ? 'Page Not Found - Darun' : '페이지를 찾을 수 없습니다 - 다른',
  };
}

export default async function NotFound() {
  const locale = normalizeLocale(await getLocale());
  const isKo = locale === 'ko';

  return (
    <Layout>
      <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col justify-center">
        <ContentArea className="flex items-center justify-center py-16 md:py-24">
          <div className="flex w-full max-w-lg flex-col items-start gap-6">
            <div className="flex flex-col gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-foreground [word-break:keep-all] sm:text-3xl">
                {isKo ? '페이지를 찾을 수 없습니다' : 'Page Not Found'}
              </h1>
              <p className="max-w-md text-base leading-relaxed text-muted-foreground [word-break:keep-all]">
                {isKo
                  ? '요청하신 페이지가 삭제되었거나 잘못된 경로입니다. 아래 링크를 통해 다시 탐색해 보세요.'
                  : 'The page you are looking for does not exist or has been moved.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/"
                className="inline-flex rounded-xl motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2"
              >
                <Button as="span" variant="shadow" color="primary" size="md" className="motion-reduce:transition-none">
                  {isKo ? '홈으로 이동' : 'Go to Home'}
                </Button>
              </Link>
              <Link
                href="/ranking"
                className="inline-flex rounded-xl motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2"
              >
                <Button
                  as="span"
                  variant="shadow"
                  color="secondary"
                  size="md"
                  className="motion-reduce:transition-none"
                >
                  {isKo ? '인기 랭킹 보기' : 'Explore Ranking'}
                </Button>
              </Link>
            </div>
          </div>
        </ContentArea>
      </main>
    </Layout>
  );
}
