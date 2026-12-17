import 'reflect-metadata';

import '../config';
import { GetAccount } from '@darun/accounts-domain';
import { createAuthChecker, createLambdaHandler, createServer } from '@darun/utils-apollo-server';
import * as Sentry from '@sentry/aws-serverless';
import { APIGatewayProxyHandlerV2 } from 'aws-lambda';
import { GraphQLISODateTime } from 'type-graphql';
import { Container } from 'typedi';
import { createGraphQLDescriptionPrecondition } from '../app/graphqlDescriptionPrecondition';
import { createGraphQLDiagnostics } from '../app/graphqlDiagnostics';
import { resolvers } from '../app/resolvers';
import { createPostgresConnection } from '../config/database';
import { IS_LOCAL } from '../config/environment';
import { createGraphQLContext, screenshotRegistrationPlugin, verifiedQuestionViewer } from './context';

export const handler: APIGatewayProxyHandlerV2 = Sentry.wrapHandler(
  createLambdaHandler(
    [createPostgresConnection],
    createServer({
      options: {
        resolvers,
        container: Container,
        emitSchemaFile: IS_LOCAL ? 'schema.graphql' : false,
        authChecker: createAuthChecker(),
        scalarsMap: [{ type: Date, scalar: GraphQLISODateTime }],
      },
      config: {
        playground: IS_LOCAL,
        plugins: [createGraphQLDescriptionPrecondition(), createGraphQLDiagnostics(), screenshotRegistrationPlugin],
      },
    }),
    {
      context: async ({ event }) => {
        const authToken = event.headers?.['authorization']?.replace('Bearer ', '');
        // Trust only the source IP set by API Gateway from the TCP peer.
        // x-forwarded-for is client-controlled and trivially spoofable, so it
        // must never feed auth, rate-limit, or vote-fraud decisions.
        const clientIp = event.requestContext?.http?.sourceIp;

        return {
          ...createGraphQLContext({
            requestId: event.requestContext.requestId,
            authToken,
            clientIp,
            getAccountUseCase: Container.get(GetAccount),
          }),
          questionViewer: verifiedQuestionViewer(event.headers?.['x-darun-question-viewer']),
        };
      },
    }
  )
);
