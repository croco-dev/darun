import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { ErrorLink } from '@apollo/client/link/error';
import { HttpLink } from '@apollo/client/link/http';
import { RetryLink } from '@apollo/client/link/retry';
import { createTimeoutLink, getMissingGraphQLFields, shouldRetryOperation } from '@darun/utils-apollo-client/client';
import { FirebaseAuthService } from '@darun/utils-auth-service-firebase';
import {
  isScreenshotPatternExamplesSchemaMissing,
  screenshotDetailSchemaCompatibility,
} from '../features/screenshots/screenshotDetailSchemaCompatibility';

const httpErrorLink = new ErrorLink(({ error, operation }) => {
  if (
    operation.operationName === 'VisualScreenshotComparisons' &&
    getMissingGraphQLFields(error, 'Query', new Set(['visualScreenshotComparisons']))
  )
    return;

  if (operation.operationName === 'VisualScreenshotPatternExamples' && isScreenshotPatternExamplesSchemaMissing(error))
    return;

  if (
    operation.operationName === 'VisualScreenshotsBeforeOnDetail' &&
    CombinedGraphQLErrors.is(error) &&
    error.errors.length === 1 &&
    error.errors[0]?.extensions?.['code'] === 'GRAPHQL_VALIDATION_FAILED' &&
    error.errors[0]?.message === 'Unknown argument "before" on field "Query.visualScreenshots".'
  ) {
    return;
  }

  if (CombinedGraphQLErrors.is(error)) {
    error.errors.forEach(({ message, locations, path }) => {
      const locationText = locations?.map(location => `${location.line}:${location.column}`).join(', ') ?? '-';
      const pathText = path?.join('.') ?? '-';

      console.error(`[GraphQL error] ${message} | location=${locationText} | path=${pathText}`);
    });

    return;
  }

  console.error(`[Network error]: ${error.name}: ${error.message}`);
});

const httpLink = new HttpLink({
  uri: process.env['NEXT_PUBLIC_GRAPHQL_URL'] ?? '',
  credentials: 'include',
});

const apolloClient = new ApolloClient({
  cache: new InMemoryCache(),
  link: ApolloLink.from([
    new RetryLink({
      delay: {
        initial: 100,
        jitter: true,
      },
      attempts: {
        max: 2,
        retryIf: shouldRetryOperation,
      },
    }),
    httpErrorLink,
    createTimeoutLink(),
    screenshotDetailSchemaCompatibility,
    httpLink,
  ]),
});

const authService = new FirebaseAuthService({
  waitForSignOutConfirmation: true,
  projectId: process.env['NEXT_PUBLIC_FIREBASE_PROJECT_ID'] ?? 'darun-io',
  authDomain: process.env['NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN'] ?? 'darun-io.firebaseapp.com',
  privateKey: process.env['FIREBASE_PRIVATE_KEY'] ?? '',
  clientEmail: process.env['FIREBASE_CLIENT_EMAIL'] ?? '',
  apiKey: process.env['NEXT_PUBLIC_FIREBASE_API_KEY'] ?? '',
});

export const container = {
  authService,
  httpLink,
  apolloClient,
};
