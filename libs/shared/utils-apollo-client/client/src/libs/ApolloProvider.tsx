'use client';

import { ApolloClient, ApolloLink } from '@apollo/client';
import { SetContextLink } from '@apollo/client/link/context';
import { ApolloProvider as ReactApolloProvider } from '@apollo/client/react';
import type { Cookies } from 'next-client-cookies';
import React, { ReactNode, useEffect, useState } from 'react';

export type IdTokenResolver = (
  cookieToken: string | undefined,
  operation: { readonly operationType: string }
) => Promise<string | undefined>;

type ApolloProviderProps = {
  cookies: Cookies;
  children: ReactNode;
  makeClient: () => ApolloClient;
  scopeKey?: string;
  /** Replaces the cookie token, which can expire while a page stays open. A rejection fails the request unsent. */
  resolveIdToken?: IdTokenResolver;
};

const AUTH_LINK_ATTACHED = Symbol.for('@darun/auth-link-attached');
const clientCookiesMap = new WeakMap<ApolloClient, Cookies>();

type LinkableApolloClient = ApolloClient & {
  readonly link: ApolloLink;
  setLink(newLink: ApolloLink): void;
  [AUTH_LINK_ATTACHED]?: boolean;
};

export function ApolloProvider({ cookies, children, makeClient, scopeKey, resolveIdToken }: ApolloProviderProps) {
  const createScopedClient = () => {
    const apolloClient = makeClient() as LinkableApolloClient;
    clientCookiesMap.set(apolloClient, cookies);

    if (apolloClient[AUTH_LINK_ATTACHED]) {
      return apolloClient;
    }

    const authLink = new SetContextLink(async ({ headers }, operation) => {
      const currentCookies = clientCookiesMap.get(apolloClient);
      const cookieToken = currentCookies?.get('idToken');
      const token = resolveIdToken ? await resolveIdToken(cookieToken, operation) : cookieToken;
      return {
        headers: {
          ...headers,
          ...(token && { Authorization: `Bearer ${token}` }),
        },
      };
    });

    apolloClient.setLink(ApolloLink.from([authLink, apolloClient.link]));
    apolloClient[AUTH_LINK_ATTACHED] = true;
    return apolloClient;
  };
  const [scope, setScope] = useState(() => ({ key: scopeKey, client: createScopedClient() }));
  if (scope.key !== scopeKey) setScope({ key: scopeKey, client: createScopedClient() });
  const { client } = scope;

  useEffect(() => {
    clientCookiesMap.set(client, cookies);
  }, [client, cookies]);

  return <ReactApolloProvider client={client}>{children}</ReactApolloProvider>;
}
