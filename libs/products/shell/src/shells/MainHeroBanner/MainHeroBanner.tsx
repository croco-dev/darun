'use client';

import { ContentArea } from '@darun/ui';
import type { ReactNode } from 'react';

type MainHeroBannerProps = { headline: ReactNode; search?: ReactNode };

export const MainHeroBanner = ({ headline, search }: MainHeroBannerProps) => (
  <section data-testid="home-hero" className="border-b border-border bg-background">
    <ContentArea className="flex flex-col gap-6 pb-10 pt-10 sm:pb-12 sm:pt-14 md:gap-8 md:pb-14 md:pt-16">
      <h1 className="max-w-3xl text-3xl font-bold leading-tight tracking-tight text-foreground break-keep sm:text-4xl md:text-5xl md:leading-[1.1]">
        {headline}
      </h1>
      {search}
    </ContentArea>
  </section>
);
