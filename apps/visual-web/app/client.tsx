'use client';

import { AuthProvider } from '@darun/provider-auth/client';
import { ToastProvider } from '@darun/ui';
import { ApolloProvider, type IdTokenResolver } from '@darun/utils-apollo-client/client';
import { useCookies } from 'next-client-cookies';
import { ReactNode } from 'react';
import { container } from './container';

// Visual is readable signed out, so a token that cannot be renewed must not fail the request.
const resolveIdToken: IdTokenResolver = async cookieToken =>
  (await container.authService.getIdToken().catch(() => undefined)) ?? cookieToken;

export const ClientRootProvider = ({ children }: { children: ReactNode }) => {
  const cookies = useCookies();
  return (
    <ApolloProvider makeClient={() => container.apolloClient} cookies={cookies} resolveIdToken={resolveIdToken}>
      <AuthProvider authService={container.authService} cookies={cookies} navigateToStoredRedirect={false}>
        <ToastProvider>{children}</ToastProvider>
      </AuthProvider>
    </ApolloProvider>
  );
};
