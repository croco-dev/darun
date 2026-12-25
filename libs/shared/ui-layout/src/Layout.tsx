'use client';

import { ArrowUp, ContentArea, focusRingClassName } from '@darun/ui';
import { useLocale, useTranslations } from 'next-intl';
import { ReactNode, useEffect, useState } from 'react';

import { Footer } from './libs/Footer';
import { Header } from './libs/Header';

function ScrollToTopButton() {
  const t = useTranslations('Layout');
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setVisible(window.scrollY > 400);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    // The button hides at the top of the page, so focus left on it would be lost.
    document.getElementById('main-content')?.focus({ preventScroll: true });
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'instant' : 'smooth' });
  };

  return (
    <button
      type="button"
      onClick={scrollToTop}
      tabIndex={visible ? 0 : -1}
      aria-hidden={!visible}
      aria-label={t('scrollToTop')}
      title={t('scrollToTop')}
      className={`${focusRingClassName} fixed bottom-[calc(max(1.5rem,env(safe-area-inset-bottom,1.5rem))_+_var(--bottom-dock-tray,0px)_+_var(--bottom-dock-toasts,0px))] right-[max(1.5rem,env(safe-area-inset-right,1.5rem))] z-40 flex h-10 w-10 items-center justify-center rounded-full border border-border-strong bg-background text-foreground shadow-dropdown transition-[opacity,background-color] duration-200 hover:bg-muted motion-reduce:transition-none ${visible ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'}`}
    >
      <ArrowUp size={18} className="stroke-[2.25]" />
    </button>
  );
}

/** `hideHeaderSearch` is for pages whose own search field is the first thing on screen. */
export function Layout({ children, hideHeaderSearch = false }: { children: ReactNode; hideHeaderSearch?: boolean }) {
  const t = useTranslations('Layout');
  const locale = useLocale();
  const skipToContentText = t('skipToContent');

  return (
    // The bottom padding keeps the footer reachable above the compare tray while it is open.
    <div className="flex min-h-dvh flex-col bg-background pb-[var(--bottom-dock-tray,0px)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-md focus:ring-2 focus:ring-ring/60"
      >
        {skipToContentText}
      </a>
      <Header hideSearch={hideHeaderSearch} />
      <div id="main-content" tabIndex={-1} className="flex flex-1 flex-col focus:outline-none">
        {locale === 'en' && (
          <ContentArea className="py-2">
            <p className="text-xs text-muted-foreground">{t('originalContentNotice')}</p>
          </ContentArea>
        )}
        {children}
      </div>
      <Footer />
      <ScrollToTopButton />
    </div>
  );
}
