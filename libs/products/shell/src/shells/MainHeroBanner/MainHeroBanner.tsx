'use client';

import { ContentArea } from '@darun/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

type MainHeroBannerProps = { headline: ReactNode };

export const MainHeroBanner = ({ headline }: MainHeroBannerProps) => {
  const t = useTranslations('Main.hero');

  return (
    <section data-testid="home-hero" className="border-b border-border bg-background">
      <ContentArea className="flex flex-col gap-4 pb-10 pt-10 sm:pb-12 sm:pt-14 md:pb-14 md:pt-16">
        <h1 className="max-w-3xl text-3xl font-bold leading-tight tracking-tight text-foreground [word-break:keep-all] sm:text-4xl md:text-5xl md:leading-[1.1]">
          {headline}
        </h1>
        <p className="max-w-2xl text-base leading-relaxed text-muted-foreground [word-break:keep-all] md:text-lg">
          {t('subDescription')}
        </p>
      </ContentArea>
    </section>
  );
};
