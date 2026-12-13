'use client';

import { MagazineInfoSection } from '@darun/magazines-shell';
import { Breadcrumb, ContentArea } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useLocale } from 'next-intl';
import type { ReactNode } from 'react';

export const MagazineContentPage = ({
  params: { slug },
  title,
  beforeArticle,
  children,
}: {
  params: { slug: string; locale?: string };
  title?: string;
  beforeArticle?: ReactNode;
  children?: ReactNode;
}) => {
  const locale = useLocale();
  const isKo = locale === 'ko';

  return (
    <Layout>
      <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col">
        <ContentArea className="flex flex-col gap-6 pt-5 pb-12 sm:pt-6 sm:pb-16 md:gap-8 md:pt-8 md:pb-20">
          <Breadcrumb
            touchTarget
            data-testid="breadcrumb-magazine"
            ariaLabel={isKo ? '탐색 경로' : 'Breadcrumb'}
            items={[
              { label: isKo ? '홈' : 'Home', href: `/${locale}` },
              { label: isKo ? '매거진' : 'Magazines', href: `/${locale}/magazines` },
              { label: title ?? slug, ariaCurrent: 'page' },
            ]}
          />
          {beforeArticle}
          <MagazineInfoSection slug={slug} />
          {children}
        </ContentArea>
      </main>
    </Layout>
  );
};
