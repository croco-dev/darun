import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { ErrorLink } from '@apollo/client/link/error';
import { HttpLink } from '@apollo/client/link/http';
import { RetryLink } from '@apollo/client/link/retry';
import { magazineProductSchemaCompatibility } from '@darun/magazines-shell/schema-compatibility';
import {
  ProductPublishReviewUnavailableError,
  productLinkSchemaCompatibility,
  productPublishReviewSchemaCompatibility,
} from '@darun/products-feature';
import { createTimeoutLink, shouldRetryOperation } from '@darun/utils-apollo-client/client';
import { FirebaseAuthService } from '@darun/utils-auth-service-firebase';
import { companyDetailSchemaCompatibility } from '../features/companies/companyDetailSchemaCompatibility';
import { llmJobHistoryCompatibility } from '../features/llm-jobs/llmJobHistoryCompatibility';
import { productContentReviewRefreshLink } from '../features/products/productContentReviewRefreshLink';
import {
  researchProductScopeSchemaCompatibility,
  ResearchProductScopeUnavailableError,
} from '../features/products/researchProductScopeSchemaCompatibility';
import { screenshotCaptureSchemaCompatibility } from '../features/products/screenshotCaptureSchemaCompatibility';

// Their messages name unpublished features, comparisons and flows.
const screenshotReferenceErrorCodes: readonly unknown[] = [
  'product-screenshot/used-by-features',
  'product-screenshot/used-by-comparisons',
  'product-screenshot/in-use',
];

function logGraphQLErrors(errors: CombinedGraphQLErrors['errors']) {
  for (const entry of errors) {
    if (!entry) continue;
    const { message, locations, path, extensions } = entry;
    const locationText = locations?.map(location => `${location.line}:${location.column}`).join(', ') ?? '-';
    const pathText = path?.join('.') ?? '-';
    const rawCode = extensions?.['code'];
    const code = typeof rawCode === 'string' && rawCode ? ` [code: ${rawCode}]` : '';
    const detail = screenshotReferenceErrorCodes.includes(rawCode) ? '' : ` ${message}`;

    console.error(`[GraphQL error]${code}${detail} | location=${locationText} | path=${pathText}`);
  }
}

const httpErrorLink = new ErrorLink(({ error, operation }) => {
  const fetchOptions = operation.getContext().fetchOptions as RequestInit | undefined;
  if (error.name === 'AbortError' && fetchOptions?.signal?.aborted) return;
  if (error instanceof ProductPublishReviewUnavailableError || error instanceof ResearchProductScopeUnavailableError) {
    return;
  }

  if (CombinedGraphQLErrors.is(error)) {
    logGraphQLErrors(error.errors);
    return;
  }

  const serverError = error as {
    statusCode?: number;
    result?: unknown;
    message?: string;
  };
  if (serverError?.statusCode || serverError?.result) {
    console.error(
      `[Server error HTTP ${serverError.statusCode ?? 'unknown'}]:`,
      serverError.result ?? serverError.message,
      '\nFull error:',
      error
    );
    return;
  }

  console.error(`[Network error]:`, error);
});

const httpLink = new HttpLink({
  uri: process.env['NEXT_PUBLIC_GRAPHQL_URL'] ?? '',
  credentials: 'include',
});

const operationExtensionsLink = new ApolloLink((operation, forward) => {
  const { screenshotRegistrationId, darunExpectedDescriptionHash, http } = operation.getContext();
  if (screenshotRegistrationId !== undefined) {
    operation.extensions.screenshotRegistrationId = screenshotRegistrationId;
  }
  if (darunExpectedDescriptionHash !== undefined) {
    operation.extensions.darunExpectedDescriptionHash = darunExpectedDescriptionHash;
  }
  if (screenshotRegistrationId !== undefined || darunExpectedDescriptionHash !== undefined) {
    operation.setContext({ http: { ...http, includeExtensions: true } });
  }
  return forward(operation);
});

export { shouldRetryOperation };

const apolloClient = new ApolloClient({
  cache: new InMemoryCache({
    typePolicies: {
      Magazine: { fields: { adminProductReferences: { merge: false } } },
    },
  }),
  link: ApolloLink.from([
    new RetryLink({
      delay: {
        initial: 100,
        jitter: true,
      },
      attempts: {
        max: 3,
        retryIf: (error, operation) =>
          !(error instanceof ProductPublishReviewUnavailableError) &&
          !(error instanceof ResearchProductScopeUnavailableError) &&
          shouldRetryOperation(error, operation),
      },
    }),
    httpErrorLink,
    createTimeoutLink(),
    productLinkSchemaCompatibility,
    productPublishReviewSchemaCompatibility,
    llmJobHistoryCompatibility,
    magazineProductSchemaCompatibility,
    productContentReviewRefreshLink,
    companyDetailSchemaCompatibility,
    screenshotCaptureSchemaCompatibility,
    researchProductScopeSchemaCompatibility,
    operationExtensionsLink,
    httpLink,
  ]),
});

const authService = new FirebaseAuthService({
  projectId: process.env['NEXT_PUBLIC_FIREBASE_PROJECT_ID'] ?? 'darun-io',
  authDomain: process.env['NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN'] ?? 'darun-io.firebaseapp.com',
  privateKey: process.env['FIREBASE_PRIVATE_KEY'] ?? '',
  clientEmail: process.env['FIREBASE_CLIENT_EMAIL'] ?? '',
  apiKey: process.env['NEXT_PUBLIC_FIREBASE_API_KEY'] ?? '',
});

export const createAuthService = () =>
  new FirebaseAuthService({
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
  createAuthService,
};
