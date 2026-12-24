'use client';

import { initPostHog } from '@darun/analytics-client';
import { AuthProvider } from '@darun/provider-auth/client';
import { ToastProvider } from '@darun/ui';
import { ApolloProvider } from '@darun/utils-apollo-client/client';
import { useCookies } from 'next-client-cookies';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { ReactNode } from 'react';

import { container } from './container';
import { SiteCompareTray } from './SiteCompareTray';

export const ClientRootProvider = ({ children }: { children: ReactNode }) => {
  const cookies = useCookies();
  const locale = useLocale();
  const t = useTranslations('Common');
  const pathname = usePathname();
  initPostHog();
  return (
    <ApolloProvider scopeKey={`${locale}:${pathname}`} makeClient={container.createApolloClient} cookies={cookies}>
      <AuthProvider authService={container.authService} cookies={cookies}>
        <ToastProvider closeAriaLabel={t('closeNotification')}>
          {children}
          <SiteCompareTray />
        </ToastProvider>
      </AuthProvider>
    </ApolloProvider>
  );
};
