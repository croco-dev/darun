import { HttpLink, InMemoryCache } from '@apollo/client';

import { createApolloClient, createTimeoutLink } from '@darun/utils-apollo-client/client';
import { FirebaseAuthService } from '@darun/utils-auth-service-firebase';
import { flowSchemaCompatibility } from '../features/flows/flowSchemaCompatibility';
import { screenshotDetailSchemaCompatibility } from '../features/screenshots/screenshotDetailSchemaCompatibility';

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
      privateKey: process.env['FIREBASE_PRIVATE_KEY'] ?? '',
      clientEmail: process.env['FIREBASE_CLIENT_EMAIL'] ?? '',
      apiKey: process.env['NEXT_PUBLIC_FIREBASE_API_KEY'] ?? '',
    });
  }

  get httpLink() {
    return new HttpLink({
      uri: process.env['GRAPHQL_INTERNAL_URL'] ?? process.env['NEXT_PUBLIC_GRAPHQL_URL'] ?? '',
      credentials: 'include',
    });
  }
  get serverApolloClient() {
    return createApolloClient(
      [createTimeoutLink(), screenshotDetailSchemaCompatibility, flowSchemaCompatibility, this.httpLink],
      new InMemoryCache()
    );
  }

  get baseUrl() {
    return process.env['NEXT_PUBLIC_BASE_URL'] ?? 'localhost:3000';
  }
}

export const container = Container.getInstance();
