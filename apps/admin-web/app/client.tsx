'use client';

import { AuthProvider } from '@darun/provider-auth/client';
import { ApolloProvider } from '@darun/utils-apollo-client/client';
import { createTheme, MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { useCookies } from 'next-client-cookies';
import { ReactNode } from 'react';
import { createAdminIdTokenResolver } from '../features/auth/adminIdToken';
import { container } from './container';

const resolveIdToken = createAdminIdTokenResolver(container.authService);

// Notifications use `teal` for success and `red` for failure; map them onto the brand leaf/cherry scales.
const theme = createTheme({
  fontFamily: 'inherit',
  colors: {
    teal: [
      '#F2F7F4',
      '#E7F0EC',
      '#CFE1D9',
      '#B7D3C6',
      '#A0C4B3',
      '#88B5A0',
      '#70A68C',
      '#5C9479',
      '#4D7C66',
      '#3E6452',
    ],
    red: ['#F9F0F1', '#F3E4E6', '#E8CACD', '#DCAFB4', '#D0949C', '#C47983', '#B95F6A', '#A74955', '#8D3E48', '#72323A'],
  },
  primaryShade: 8,
});

export const ClientRootProvider = ({ children }: { children: ReactNode }) => {
  const cookies = useCookies();

  return (
    <ApolloProvider makeClient={() => container.apolloClient} cookies={cookies} resolveIdToken={resolveIdToken}>
      <AuthProvider authService={container.authService} cookies={cookies}>
        <MantineProvider theme={theme}>
          <Notifications position="top-right" zIndex={1000} />
          {children}
        </MantineProvider>
      </AuthProvider>
    </ApolloProvider>
  );
};
