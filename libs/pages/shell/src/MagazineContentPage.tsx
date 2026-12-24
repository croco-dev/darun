'use client';

import { MagazineInfoSection } from '@darun/magazines-shell';
import { Breadcrumb, ContentArea, pageFrameClassName } from '@darun/ui';
import { Layout } from '@darun/ui-layout';
import { useLocale, useTranslations } from 'next-intl';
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
  const common = useTranslations('Common');
  const magazine = useTranslations('Magazine.index');

  return (
    <Layout>
      <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col">
        <ContentArea className={pageFrameClassName}>
          <Breadcrumb
            data-testid="breadcrumb-magazine"
            locale={locale}
            items={[
              { label: common('home'), href: `/${locale}` },
              { label: magazine('title'), href: `/${locale}/magazines` },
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
