import { type ApolloLink, HttpLink, InMemoryCache } from '@apollo/client';
import { magazineProductSchemaCompatibility } from '@darun/magazines-shell/schema-compatibility';
import { alternativeDetailsSchemaCompatibility } from '@darun/products-shell';

import { createApolloClient, createTimeoutLink } from '@darun/utils-apollo-client/client';
import { FirebaseAuthService } from '@darun/utils-auth-service-firebase';
import { searchResultsSchemaCompatibility } from './searchResultsSchemaCompatibility';

const FIREBASE_PRIVATE_KEY = process.env['FIREBASE_PRIVATE_KEY'];

const FIREBASE_CLIENT_EMAIL = process.env['FIREBASE_CLIENT_EMAIL'];

class Container {
  private static instance: Container;
  public static getInstance() {
    Container.instance ??= new Container();

    return Container.instance;
  }

  get authService() {
    return new FirebaseAuthService({
      projectId: process.env['NEXT_PUBLIC_FIREBASE_PROJECT_ID'] ?? 'darun-io',
      authDomain: process.env['NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN'] ?? 'darun-io.firebaseapp.com',
      privateKey: FIREBASE_PRIVATE_KEY ?? '',
      clientEmail: FIREBASE_CLIENT_EMAIL ?? '',
      apiKey: process.env['NEXT_PUBLIC_FIREBASE_API_KEY'] ?? '',
    });
  }

  get httpLink() {
    return new HttpLink({
      uri:
        process.env['GRAPHQL_INTERNAL_URL'] ??
        process.env['NEXT_PUBLIC_GRAPHQL_URL'] ??
        'http://localhost:4000/graphql',
      credentials: 'include',
    });
  }
  createServerApolloClient(beforeHttpLink?: ApolloLink) {
    return createApolloClient(
      [
        createTimeoutLink(),
        magazineProductSchemaCompatibility,
        alternativeDetailsSchemaCompatibility,
        searchResultsSchemaCompatibility,
        ...(beforeHttpLink ? [beforeHttpLink] : []),
        this.httpLink,
      ],
      new InMemoryCache()
    );
  }

  get baseUrl() {
    return process.env['NEXT_PUBLIC_BASE_URL'] ?? 'localhost:3000';
  }
}

export const container = Container.getInstance();
