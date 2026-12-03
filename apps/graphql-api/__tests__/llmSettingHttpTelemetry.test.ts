import 'reflect-metadata';
import { HeaderMap, type ApolloServer } from '@apollo/server';
import type { LlmSetting, LlmSettingWrite } from '@darun/translation-domain';
import { LlmSettingService } from '@darun/translation-service';
import { createServer as createApolloServer } from '@darun/utils-apollo-server';
import { AuthRole } from '@darun/utils-apollo-server';
import { createSentryApolloLogPlugin, sentryRequestRedaction } from '@darun/utils-sentry';
import { mockedMethods } from '@darun/utils-vitest-config/testing';
import * as Sentry from '@sentry/node';
import bodyParser from 'body-parser';
import type * as GraphQL from 'graphql';
import { Arg, Authorized, Mutation, Resolver } from 'type-graphql';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createServer, request, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { LlmSettingResolver } from '../../../libs/translation/feature/src/LlmSetting.resolver';
import { createCredentialCoercionFixture } from './llmSettingCredential.fixture';
import { settingRepositoryFixture } from './llmSettingRepository.fixture';

const { GraphQLError } = createRequire(`${process.cwd()}/package.json`)('graphql') as typeof GraphQL;

@Resolver()
class HttpDiagnosticResolver {
  settingConsoleCollected?: Promise<void>;

  @Authorized([AuthRole.Admin])
  @Mutation(() => String)
  diagnosticSuccess(): string {
    return 'HTTP fixture ready';
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => Boolean)
  diagnosticExclusionFailure(@Arg('exclusionNote', () => String, { nullable: true }) exclusionNote?: string): never {
    // A database error can retain the input in both its message and diagnostic properties.
    throw Object.assign(new Error(`Synthetic exclusion storage failure: ${exclusionNote}`), {
      params: [exclusionNote],
    });
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => String)
  async diagnosticFailure(): Promise<never> {
    await this.settingConsoleCollected;
    throw new GraphQLError('Synthetic HTTP search failure: index unavailable', {
      extensions: { code: 'HTTP_SEARCH_FIXTURE_FAILED', diagnostic: 'retry HTTP index fixture' },
    });
  }
}
// Keep credentials out of source context while retaining the existing masking oracle.
const apiKey = `synthetic-http-provider-${randomUUID()}-+/= a71c`;
const braveApiKey = `synthetic-http-brave-${randomUUID()}-/+= b92d`;
const environmentKey = `synthetic-http-environment-${randomUUID()}`;
const endpoint = 'https://public-provider.example.com/v1';
const model = 'fixture/http-non-sensitive-model';
const selection = '{ apiKeyMasked braveApiKeyMasked model }';
const diagnostic = { query: 'mutation HttpDiagnostics { unrelated: diagnosticFailure }' };
const ready = { query: 'mutation HttpReady { diagnosticSuccess }' };
const consoleDiagnostics: unknown[][] = [];
const { coercionCases } = createCredentialCoercionFixture('synthetic-http');
// Duplicate ObjectFields keep every occurrence in the AST while the JS conversion
// keeps only the last value; percent hex digits fold case-insensitively in whole-key
// comparisons, so lowercase and mixed variants of a rejected property name must match.
const duplicateFieldSecret = `synthetic-http-duplicate-${randomUUID()}`;
const nestedVariableSecret = `synthetic-http-nested-variable-${randomUUID()}`;
const uriProperty = `credential/${randomUUID()}a+b c`;
const uriPropertyHexKeys = [
  uriProperty,
  encodeURI(uriProperty),
  encodeURIComponent(uriProperty),
  encodeURI(uriProperty).replace(/%[\dA-Fa-f]{2}/g, octet => octet.toLowerCase()),
  encodeURIComponent(uriProperty).replace(/%[\dA-Fa-f]{2}/g, octet => octet.toLowerCase()),
  // Mixed hex case: lowercase the first two escapes of each stored form, uppercase the rest.
  encodeURIComponent(uriProperty).replace(/%[\dA-Fa-f]{2}/g, (octet, offset) =>
    offset < 20 ? octet.toLowerCase() : octet.toUpperCase()
  ),
];

interface Operation {
  query: string;
  variables?: Record<string, unknown>;
}
interface Result {
  data?: Record<string, unknown> | null;
  errors?: { message: string; path: string[]; extensions: { code: string } }[];
}

function saveOperation(encoding: 'variables' | 'inline' | 'defaults'): Operation {
  if (encoding === 'inline')
    return {
      query: `mutation HttpSave { saved: updateLlmSetting(endpoint: "${endpoint}", model: "${model}", apiKey: "${apiKey}", braveApiKey: "${braveApiKey}") ${selection} }`,
    };
  const defaults = encoding === 'defaults';
  return {
    query: `mutation HttpSave($providerCredential: String${defaults ? ` = "${apiKey}"` : ''}, $searchCredential: String${defaults ? ` = "${braveApiKey}"` : ''}) {
      saved: updateLlmSetting(endpoint: "${endpoint}", model: "${model}", apiKey: $providerCredential, braveApiKey: $searchCredential) ${selection}
    }`,
    ...(defaults ? {} : { variables: { providerCredential: apiKey, searchCredential: braveApiKey } }),
  };
}

// Run this file in an isolated Vitest fork: SDK instrumentation and the ephemeral HTTP
// server belong to that process. No database, provider, or Sentry network transport is used.
describe('HTTP batches through the registered Apollo Sentry boundary', () => {
  let apollo: ApolloServer;
  let httpServer: Server;
  let port: number;
  const events: Sentry.Event[] = [];
  const transactions: Sentry.Event[] = [];
  const envelopes: Sentry.Envelope[] = [];
  const integrationBodies: unknown[] = [];
  const transactionBodies: unknown[] = [];
  const sdkCookieAttributes: Record<string, unknown>[] = [];
  const sdkErrorDiagnostics: {
    eventId?: string;
    transaction?: string;
    stack?: string;
    exception: Sentry.Event['exception'];
  }[] = [];
  const transportSend = vi.fn(async (envelope: Sentry.Envelope) => {
    envelopes.push(envelope);
    for (const [header, payload] of envelope[1]) {
      if (header.type === 'event') events.push(payload as Sentry.Event);
      if (header.type === 'transaction') transactions.push(payload as Sentry.Event);
    }
    return {};
  });
  const diagnosticResolver = new HttpDiagnosticResolver();
  let settingResolver: LlmSettingResolver;
  let settingConsoleArguments: unknown[] | undefined;
  let collectSettingConsole: ((args: unknown[]) => void) | undefined;
  let cancelSettingConsole: (() => void) | undefined;
  const writeSetting = vi.fn(async (input: LlmSettingWrite): Promise<LlmSetting> => ({
    id: 'default',
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    ...input,
  }));
  const repository = settingRepositoryFixture(
    vi.fn(async () => null),
    writeSetting
  );

  beforeAll(async () => {
    expect(process.versions.node.split('.')[0], 'HTTP telemetry requires the production Node 22 runtime').toBe('22');
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      consoleDiagnostics.push(args);
      // Console instrumentation records its breadcrumb before calling this spy.
      collectSettingConsole?.(args);
    });
    Sentry.init({
      dsn: 'https://synthetic@telemetry.invalid/1',
      integrations: [Sentry.extraErrorDataIntegration({ depth: 5 })],
      // Only this synthetic fixture samples every request; production remains at 0.1.
      tracesSampleRate: 1,
      ...sentryRequestRedaction,
      beforeSend: (event, hint) => {
        // Snapshot actual SDK output, not an invented event. Observe both sides of
        // the common boundary so a lost stack cannot be excused as GET behavior.
        sdkErrorDiagnostics.push({
          eventId: event.event_id,
          transaction: event.transaction,
          stack: hint.originalException instanceof Error ? hint.originalException.stack : undefined,
          exception: event.exception ? JSON.parse(JSON.stringify(event.exception)) : undefined,
        });
        return sentryRequestRedaction.beforeSend(event);
      },
      sendClientReports: false,
      transport: () => ({ send: transportSend, flush: async () => true }),
    });
    const client = Sentry.getClient();
    expect(client?.getIntegrationByName('Console')).toBeDefined();
    expect(client?.getIntegrationByName('Http')).toBeDefined();
    expect(client?.getIntegrationByName('RequestData')).toBeDefined();
    expect(client?.getIntegrationByName('ContextLines')).toBeDefined();
    // Observe the real RequestData input before the common send boundary. Transactions
    // must be produced by incoming HTTP instrumentation, never startTransaction fixtures.
    client?.addEventProcessor(event => {
      const data = event.contexts?.trace?.data;
      if (data) {
        sdkCookieAttributes.push(
          Object.fromEntries(Object.entries(data).filter(([key]) => key.startsWith('http.request.header.cookie.')))
        );
      }
      if (event.type === 'transaction') transactionBodies.push(event.request?.data);
      else integrationBodies.push(event.request?.data);
      return event;
    });
    vi.stubEnv('OPEN_ROUTER_API_KEY', environmentKey);
    settingResolver = new LlmSettingResolver(new LlmSettingService(repository));
    vi.spyOn(settingResolver, 'updateLlmSetting');
    apollo = createApolloServer({
      options: {
        resolvers: [LlmSettingResolver, HttpDiagnosticResolver],
        container: {
          get: target => (target === HttpDiagnosticResolver ? diagnosticResolver : settingResolver),
        },
        authChecker: ({ context }) => context.admin === true,
      },
      config: { playground: false, plugins: [createSentryApolloLogPlugin()] },
    });
    await apollo.start();
    const jsonParser = bodyParser.json();
    httpServer = createServer((req, res) => {
      // Match local-server's JSON middleware, including its async request context binding.
      jsonParser(req, res, parseError => {
        if (parseError) {
          res.statusCode = 400;
          res.end(String(parseError));
          return;
        }
        const body = 'body' in req ? req.body : undefined;
        const headers = new HeaderMap();
        for (const [key, value] of Object.entries(req.headers)) {
          if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
        }
        void apollo
          .executeHTTPGraphQLRequest({
            httpGraphQLRequest: {
              method: req.method ?? 'POST',
              headers,
              search: new URL(req.url ?? '/', 'http://fixture.invalid').search,
              body,
            },
            context: async () => ({ admin: req.headers['x-fixture-admin'] !== 'false' }),
          })
          .then(response => {
            if (response.body.kind !== 'complete') throw new Error('Expected a complete HTTP fixture response');
            res.statusCode = response.status ?? 200;
            for (const [key, value] of response.headers) res.setHeader(key, value);
            res.end(response.body.string);
          })
          .catch(error => {
            res.statusCode = 500;
            res.end(String(error));
          });
      });
    });
    await new Promise<void>(resolve => httpServer.listen(0, '127.0.0.1', resolve));
    const address = httpServer.address();
    if (!address || typeof address === 'string') throw new Error('Expected an ephemeral TCP port');
    port = address.port;
  });

  beforeEach(() => {
    events.length = 0;
    transactions.length = 0;
    envelopes.length = 0;
    transactionBodies.length = 0;
    integrationBodies.length = 0;
    consoleDiagnostics.length = 0;
    sdkErrorDiagnostics.length = 0;
    sdkCookieAttributes.length = 0;
    // A breadcrumb from an earlier HTTP request must never satisfy the batch oracle.
    Sentry.getIsolationScope().clearBreadcrumbs();
    Sentry.getCurrentScope().clearBreadcrumbs();
    settingConsoleArguments = undefined;
    collectSettingConsole = undefined;
    cancelSettingConsole = undefined;
    diagnosticResolver.settingConsoleCollected = undefined;
    mockedMethods(settingResolver).updateLlmSetting.mockClear();
    vi.stubEnv('OPEN_ROUTER_API_KEY', environmentKey);
    mockedMethods(repository).findSetting.mockClear();
    vi.mocked(writeSetting).mockClear();
  });

  afterAll(async () => {
    if (httpServer) {
      await new Promise<void>((resolve, reject) => httpServer.close(error => (error ? reject(error) : resolve())));
    }
    await apollo?.stop();
    await Sentry.close(2000);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    expect(transportSend).toHaveBeenCalled();
  });

  function waitForSettingConsole(code: string) {
    diagnosticResolver.settingConsoleCollected = new Promise<void>(resolve => {
      cancelSettingConsole = resolve;
      collectSettingConsole = args => {
        const diagnostic = args[1];
        if (
          args[0] === '[GraphQL Error]' &&
          typeof diagnostic === 'object' &&
          diagnostic !== null &&
          'code' in diagnostic &&
          diagnostic.code === code
        ) {
          settingConsoleArguments = args;
          collectSettingConsole = undefined;
          cancelSettingConsole = undefined;
          resolve();
        }
      };
    });
  }

  async function send(
    body: Operation | Operation[] | undefined,
    admin = true,
    expectedStatus = 200,
    expectedEventCount = 1,
    search = '',
    fixtureHeaders: Record<string, string> = {}
  ): Promise<Result | Result[]> {
    const rawBody = body === undefined ? undefined : JSON.stringify(body);
    const method = body === undefined ? 'GET' : 'POST';
    const response = await new Promise<string>((resolve, reject) => {
      const req = request(
        {
          host: '127.0.0.1',
          port,
          path: `/graphql${search}`,
          method,
          headers: {
            'content-type': 'application/json',
            'x-fixture-admin': String(admin),
            'x-fixture-diagnostic': 'http-fixture',
            ...fixtureHeaders,
          },
        },
        res => {
          if (res.statusCode !== expectedStatus) {
            res.resume();
            reject(new Error(`Expected HTTP ${expectedStatus}, received ${res.statusCode}`));
            return;
          }
          if (method === 'GET' && res.headers.allow !== 'POST') {
            res.resume();
            reject(new Error('GET mutation rejection must retain Allow: POST'));
            return;
          }
          const chunks: Buffer[] = [];
          res.on('data', chunk => chunks.push(Buffer.from(chunk)));
          res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
          res.on('error', reject);
        }
      );
      // A real socket deadline bounds this integration fixture; fake timers cannot drive TCP I/O.
      req.setTimeout(2000, () => req.destroy(new Error('HTTP fixture timed out')));
      req.on('error', error => {
        // Let Apollo finish a waiting resolver on socket failure, but never pass the HTTP assertion.
        cancelSettingConsole?.();
        cancelSettingConsole = undefined;
        collectSettingConsole = undefined;
        reject(error);
      });
      req.end(rawBody);
    });
    expect(await Sentry.flush(2000)).toBe(true);
    expect(transportSend).toHaveBeenCalled();
    expect(events).toHaveLength(expectedEventCount);
    expect(integrationBodies).toEqual(Array.from({ length: expectedEventCount }, () => rawBody));
    expect(sdkErrorDiagnostics).toHaveLength(expectedEventCount);
    for (const event of events) {
      const sdk = sdkErrorDiagnostics.find(diagnostic => diagnostic.eventId === event.event_id);
      expect(sdk).toBeDefined();
      expect(event.event_id).toMatch(/^[a-f0-9]{32}$/);
      expect(event.timestamp).toBeGreaterThan(0);
      expect(event.contexts?.trace).toMatchObject({
        trace_id: expect.stringMatching(/^[a-f0-9]{32}$/),
        span_id: expect.stringMatching(/^[a-f0-9]{16}$/),
      });
      expect(event.exception?.values?.[0].type).toEqual(sdk?.exception?.values?.[0].type);
      expect(event.exception?.values?.[0].type).toEqual(expect.stringContaining('Error'));
      expect(event.exception?.values?.[0].stacktrace?.frames).toEqual(sdk?.exception?.values?.[0].stacktrace?.frames);
    }
    const transaction = transactions.find(event => event.contexts?.trace?.op === 'http.server');
    expect(transaction, 'A real incoming HTTP transaction must reach the capture transport').toBeDefined();
    expect(transaction?.type).toBe('transaction');
    expect(transaction?.event_id).toMatch(/^[a-f0-9]{32}$/);
    expect(envelopes.flatMap(envelope => envelope[1].map(([header]) => header.type))).toContain('transaction');
    expect(transaction?.transaction).toBe(`${method} /graphql`);
    expect(transaction?.request).toMatchObject({
      method,
      url: `http://127.0.0.1:${port}/graphql`,
      headers: expect.objectContaining({ 'x-fixture-diagnostic': 'http-fixture' }),
    });
    expect(transaction?.request?.data).toBeUndefined();
    expect(transaction?.request?.query_string).toBeUndefined();
    expect(transaction?.contexts?.trace).toMatchObject({
      op: 'http.server',
      trace_id: expect.stringMatching(/^[a-f0-9]{32}$/),
      span_id: expect.stringMatching(/^[a-f0-9]{16}$/),
      data: expect.objectContaining({
        'http.response.status_code': expectedStatus,
        'http.method': method,
        'http.url': `http://127.0.0.1:${port}/graphql`,
        'http.target': '/graphql',
      }),
    });
    expect(transaction?.timestamp).toBeGreaterThan(transaction?.start_timestamp ?? 0);
    if (method === 'POST') expect(transactionBodies).toContain(rawBody);
    expectNoCredentials(envelopes, [apiKey, braveApiKey, environmentKey]);
    expectNoCredentials(consoleDiagnostics, [apiKey, braveApiKey, environmentKey]);
    return JSON.parse(response) as Result | Result[];
  }

  const post = (body: Operation | Operation[], admin = true, status = 200, count = 1) =>
    send(body, admin, status, count);

  function expectProtectedEvent(operation: string, path: string) {
    expect(events).toHaveLength(1);
    const event = events[0];
    const serialized = JSON.stringify(event);
    for (const secret of [apiKey, braveApiKey, environmentKey]) expect(serialized).not.toContain(secret);
    expect(event.request?.data).toBeUndefined();
    expect(event.request).toMatchObject({
      method: 'POST',
      url: `http://127.0.0.1:${port}/graphql`,
      headers: expect.objectContaining({ 'content-type': 'application/json', 'x-fixture-diagnostic': 'http-fixture' }),
    });
    expect(event.extra?.query).toContain(operation);
    expect(event.tags?.kind).toBe('mutation');
    expect(event.breadcrumbs).toContainEqual(expect.objectContaining({ category: 'query-path', message: path }));
    expect(event.exception?.values?.[0].stacktrace?.frames?.length).toBeGreaterThan(0);
  }

  function expectNoCredentials(value: unknown, secrets: readonly string[]) {
    const decodedFragments = new Set<string>();
    const serializedFragments = new Set<string>();
    for (const secret of secrets) {
      const escaped = JSON.stringify(secret).slice(1, -1);
      decodedFragments.add(secret).add(escaped);
      serializedFragments
        .add(secret)
        .add(escaped)
        .add(JSON.stringify(escaped).slice(1, -1))
        .add(encodeURIComponent(secret))
        .add(encodeURI(secret))
        .add(new URLSearchParams({ value: secret }).toString().slice('value='.length));
    }
    const check = (text: string, fragments: ReadonlySet<string>) => {
      for (const fragment of fragments) {
        if (text.includes(fragment)) throw new Error('Synthetic credential reached captured telemetry');
      }
    };
    const checkDecoded = (candidate: string) => {
      let decoded: string;
      try {
        decoded = decodeURIComponent(candidate);
      } catch (error) {
        if (error instanceof URIError) return;
        throw error;
      }
      check(decoded, decodedFragments);
    };
    const inspect = (value: unknown): void => {
      if (typeof value === 'string') {
        checkDecoded(value);
        if (value.includes('+')) checkDecoded(value.replace(/\+/g, ' '));
      } else if (value && typeof value === 'object') {
        for (const [key, nested] of Object.entries(value)) {
          inspect(key);
          inspect(nested);
        }
      }
    };
    // Scan keys and values once for all credentials, with percent decoding independent
    // of the production replacement patterns. Avoid constructing matchers for each field.
    check(JSON.stringify(value), serializedFragments);
    inspect(value);
  }

  it('detects serialized and decoded credential fragments in captured keys and values', () => {
    const credential = 'synthetic-key +/"줄';
    const escaped = JSON.stringify(credential).slice(1, -1);
    const mixedPercent = encodeURIComponent(credential).replace(/%[A-F0-9]{2}/g, (octet, offset) =>
      offset % 2 === 0 ? octet.toLowerCase() : octet
    );
    const form = new URLSearchParams({ value: credential }).toString().slice('value='.length);
    const captures = [
      { nested: [credential] },
      { [escaped]: 'key' },
      { nested: [escaped] },
      { nested: { [mixedPercent]: 'key' } },
      { nested: [form.replace(/%[A-F0-9]{2}/g, octet => octet.toLowerCase())] },
    ];
    for (const captured of captures) {
      expect(() => expectNoCredentials(captured, ['other-synthetic-key', credential])).toThrow(
        'Synthetic credential reached captured telemetry'
      );
    }
    expect(() => expectNoCredentials({ nested: ['malformed% encoding', 'filtered'] }, [credential])).not.toThrow();
  });

  it.each(['variable', 'inline', 'default'])('%s 방식의 비공개 제외 메모를 진단에서 가린다', async encoding => {
    const note = `synthetic-exclusion-note-${randomUUID()} +/한글`;
    const literal = JSON.stringify(note);
    const variable = encoding === 'variable';
    const operation = {
      query:
        encoding === 'inline'
          ? `mutation Exclusion { excluded: diagnosticExclusionFailure(exclusionNote: ${literal}) }`
          : `mutation Exclusion($memo: String${variable ? '' : ` = ${literal}`}) {
            excluded: diagnosticExclusionFailure(exclusionNote: $memo)
          }`,
      ...(variable ? { variables: { memo: note } } : {}),
    };

    const result = (await post(operation)) as Result;
    expect(result.errors?.[0]).toMatchObject({
      message: 'Internal server error',
      path: ['excluded'],
      extensions: { code: 'INTERNAL_SERVER_ERROR' },
    });
    expectProtectedEvent('Exclusion', 'excluded');
    expect(events[0].exception?.values?.[0].value).toContain('Synthetic exclusion storage failure');
    expectNoCredentials(envelopes, [note]);
    expectNoCredentials(consoleDiagnostics, [note]);
  });

  function expectLateDiagnosticEvent(settingCode: string, secrets: readonly string[], settingPath?: string[]) {
    const event = events.find(event => String(event.extra?.query).includes('HttpDiagnostics'));
    expect(event).toBeDefined();
    if (!event) throw new Error('Expected the late HttpDiagnostics SDK event');
    expect(event.tags?.kind).toBe('mutation');
    expect(event.breadcrumbs).toContainEqual(expect.objectContaining({ category: 'query-path', message: 'unrelated' }));
    expect(event.exception?.values?.[0].value).toBe('Synthetic HTTP search failure: index unavailable');
    expect(event.exception?.values?.[0].stacktrace?.frames?.length).toBeGreaterThan(0);
    // Node 22's actual fixture frame points at the added await. Require this
    // diagnostic function/file and its own pre/context/post source together;
    // another frame or an earlier request cannot satisfy the source oracle.
    expect(event.exception?.values?.[0].stacktrace?.frames).toContainEqual(
      expect.objectContaining({
        function: expect.stringMatching(/^HttpDiagnosticResolver\d*\.diagnosticFailure$/),
        filename: expect.stringContaining('llmSettingHttpTelemetry.test.ts'),
        lineno: expect.any(Number),
        pre_context: expect.arrayContaining([expect.stringContaining('async diagnosticFailure()')]),
        context_line: expect.stringContaining('await this.settingConsoleCollected;'),
        post_context: expect.arrayContaining([
          expect.stringContaining("throw new GraphQLError('Synthetic HTTP search failure: index unavailable'"),
        ]),
      })
    );
    expect(JSON.stringify(event)).toContain('HTTP_SEARCH_FIXTURE_FAILED');
    expect(JSON.stringify(event)).toContain('retry HTTP index fixture');
    expect(event.request?.data).toBeUndefined();
    expect(event.sdkProcessingMetadata?.normalizedRequest?.data).toBeUndefined();
    expect(event.request).toMatchObject({
      method: 'POST',
      url: `http://127.0.0.1:${port}/graphql`,
      headers: expect.objectContaining({ 'x-fixture-diagnostic': 'http-fixture' }),
    });
    expect(settingConsoleArguments).toEqual([
      '[GraphQL Error]',
      expect.objectContaining({
        code: settingCode,
        callSite: expect.stringMatching(/^\s+at .+:\d+:\d+\)?$/),
        locations: expect.arrayContaining([
          expect.objectContaining({ line: expect.any(Number), column: expect.any(Number) }),
        ]),
        path: settingPath,
      }),
    ]);
    const settingDiagnostic = settingConsoleArguments?.[1] as {
      callSite: string;
      locations: readonly GraphQL.SourceLocation[];
    };
    for (const { line, column } of settingDiagnostic.locations) {
      expect(Number.isInteger(line)).toBe(true);
      expect(line).toBeGreaterThan(0);
      expect(Number.isInteger(column)).toBe(true);
      expect(column).toBeGreaterThan(0);
    }
    expectNoCredentials(settingConsoleArguments, secrets);
    // Scopes were cleared before this request and the diagnostic resolver waited for this exact log.
    // The SDK normalizes breadcrumb.data at its default depth 3: arguments retains its
    // diagnostic object and scalar code/callSite, but that object's arrays reach depth 0.
    // Check raw path/locations above before requiring their SDK representation below.
    // The plugin's JSON copy omits undefined paths for coercion errors before normalization.
    const breadcrumb = event.breadcrumbs?.find(
      crumb =>
        crumb.category === 'console' &&
        crumb.data?.arguments?.[1]?.code === settingCode &&
        crumb.data.arguments[1].callSite === settingDiagnostic.callSite
    );
    expect(breadcrumb).toBeDefined();
    expect(breadcrumb?.data?.arguments).toEqual([
      '[GraphQL Error]',
      {
        code: settingCode,
        callSite: settingDiagnostic.callSite,
        ...(settingPath === undefined ? {} : { path: '[Array]' }),
        locations: '[Array]',
      },
    ]);
    expectNoCredentials(breadcrumb, secrets);
    expectNoCredentials(event, secrets);
  }

  for (const variable of ['providerCredential', 'searchCredential']) {
    it(`${variable}: variables-only URL search never reaches HTTP envelopes`, async () => {
      const property = `url-property-${randomUUID()}-"quote"-\\slash-+/= space`;
      const credential = { POST: false, graphql: false, [property]: false };
      const operation = saveOperation('variables');
      operation.variables = { [variable]: credential };
      // No query parameter: the POST body identifies the credential argument.
      const search = `?${new URLSearchParams({ variables: JSON.stringify({ [variable]: credential }) })}`;
      waitForSettingConsole('BAD_USER_INPUT');
      const response = await send([operation, diagnostic], true, 400, 2, search);
      if (!Array.isArray(response)) throw new Error('Expected a batched GraphQL response');
      expect(response[0].data).toBeUndefined();
      expect(response[0].errors).toEqual([
        expect.objectContaining({
          message: expect.stringContaining('String cannot represent a non string value'),
          extensions: expect.objectContaining({ code: 'BAD_USER_INPUT' }),
        }),
      ]);
      expect(response[0].errors?.[0].message).toContain(property);
      expect(response[1].errors?.[0].extensions.code).toBe('HTTP_SEARCH_FIXTURE_FAILED');
      expect(mockedMethods(settingResolver).updateLlmSetting).not.toHaveBeenCalled();
      expect(mockedMethods(repository).findSetting).not.toHaveBeenCalled();
      expect(writeSetting).not.toHaveBeenCalled();
      expectLateDiagnosticEvent('BAD_USER_INPUT', [property]);
      expectNoCredentials(envelopes, [property]);
    });
  }

  it('credential substrings in valid GraphQL variable names never reach HTTP error/transaction envelopes', async () => {
    const secret = `credential_${randomUUID().replaceAll('-', '_')}`;
    const variable = `prefix_${secret}_suffix`;
    const operation = saveOperation('variables');
    operation.query = operation.query.replaceAll('providerCredential', variable);
    operation.variables = { [variable]: secret, searchCredential: { type: false, id: false } };
    const response = await send(operation, true, 400, 1, '', { 'x-credential-echo': secret });
    expect(response).toMatchObject({ errors: [{ extensions: { code: 'BAD_USER_INPUT' } }] });
    expect(mockedMethods(settingResolver).updateLlmSetting).not.toHaveBeenCalled();
    expect(writeSetting).not.toHaveBeenCalled();
    expectNoCredentials(envelopes, [secret]);
    expect(events[0].extra?.variables).toEqual({
      'prefix_[REDACTED]_suffix': '[REDACTED]',
      searchCredential: '[REDACTED]',
    });
  });

  for (const argument of ['apiKey', 'braveApiKey']) {
    for (const encoding of ['inline', 'defaults']) {
      for (const shape of ['object', 'array']) {
        it(`${argument}: rejected ${encoding} ${shape} credentials and custom headers never reach HTTP envelopes`, async () => {
          const property = `credential_${randomUUID().replaceAll('-', '_')}`;
          const secret = `literal-${randomUUID()}-"quote"-\\slash`;
          const object = `{ ${property}: { type: ${JSON.stringify(secret)}, id: false } }`;
          const literal = shape === 'array' ? `[${object}]` : object;
          const operation = {
            query:
              encoding === 'inline'
                ? `mutation HttpRejectedLiteral { saved: updateLlmSetting(${argument}: ${literal}) ${selection} }`
                : `mutation HttpRejectedLiteral($providerCredential: String = ${literal}) { saved: updateLlmSetting(${argument}: $providerCredential) ${selection} }`,
          };
          // Validation failures may not have an Apollo operation. The independent
          // non-sensitive operation guarantees a real error envelope in this batch.
          const response = await send([operation, diagnostic], true, 400, 1, '', {
            type: secret,
            event_id: encodeURIComponent(secret),
            'x-property-echo': property,
          });
          if (!Array.isArray(response)) throw new Error('Expected a batched GraphQL response');
          expect(response[0].data).toBeUndefined();
          expect(response[0].errors).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                message: expect.stringContaining('String cannot represent a non string value'),
                extensions: expect.objectContaining({ code: 'GRAPHQL_VALIDATION_FAILED' }),
              }),
            ])
          );
          expect(response[0].errors?.[0].message).toContain(property);
          expect(response[1].errors?.[0].extensions.code).toBe('HTTP_SEARCH_FIXTURE_FAILED');
          expect(mockedMethods(settingResolver).updateLlmSetting).not.toHaveBeenCalled();
          expect(mockedMethods(repository).findSetting).not.toHaveBeenCalled();
          expect(writeSetting).not.toHaveBeenCalled();
          expectProtectedEvent('HttpDiagnostics', 'unrelated');
          expectNoCredentials(envelopes, [secret, property]);
          for (const event of [...events, ...transactions]) {
            expect(event.request?.headers).toMatchObject({
              type: '[REDACTED]',
              event_id: '[REDACTED]',
              'x-property-echo': '[REDACTED]',
            });
          }
        });
      }
    }
  }

  for (const argument of ['apiKey', 'braveApiKey']) {
    for (const source of ['runtime', 'scalar default']) {
      it(`${argument}: inline duplicate fields and nested variable ${source} never reach HTTP envelopes`, async () => {
        const duplicateField = `{ token: "${duplicateFieldSecret}", token: false, nested: { inner: $httpInlineVariable } }`;
        const operation = {
          query:
            source === 'runtime'
              ? `mutation HttpRejectedDuplicate { saved: updateLlmSetting(${argument}: ${duplicateField}) ${selection} }`
              : `mutation HttpRejectedDuplicate($httpInlineVariable: String = ${JSON.stringify(
                  nestedVariableSecret
                )}) { saved: updateLlmSetting(${argument}: ${duplicateField}) ${selection} }`,
          ...(source === 'runtime' ? { variables: { httpInlineVariable: nestedVariableSecret } } : {}),
        };
        const response = await send([operation, diagnostic], true, 400, 1, '', {
          'x-duplicate-echo': duplicateFieldSecret,
          'x-nested-echo': encodeURIComponent(nestedVariableSecret),
        });
        if (!Array.isArray(response)) throw new Error('Expected a batched GraphQL response');
        expect(response[0].data).toBeUndefined();
        expect(response[0].errors).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ message: expect.stringContaining('String cannot represent a non string value') }),
          ])
        );
        expect(response[0].errors?.[0].message).toContain(duplicateFieldSecret);
        expect(response[1].errors?.[0].extensions.code).toBe('HTTP_SEARCH_FIXTURE_FAILED');
        expect(mockedMethods(settingResolver).updateLlmSetting).not.toHaveBeenCalled();
        expect(mockedMethods(repository).findSetting).not.toHaveBeenCalled();
        expect(writeSetting).not.toHaveBeenCalled();
        expectProtectedEvent('HttpDiagnostics', 'unrelated');
        expectNoCredentials(envelopes, [duplicateFieldSecret, nestedVariableSecret]);
        for (const event of [...events, ...transactions]) {
          expect(event.request?.headers).toMatchObject({
            'x-duplicate-echo': '[REDACTED]',
            'x-nested-echo': '[REDACTED]',
          });
        }
      });
    }
  }

  for (const argument of ['apiKey', 'braveApiKey']) {
    for (const shape of ['object', 'array']) {
      for (const encoding of ['inline', 'credential const default', 'nested runtime', 'nested scalar default']) {
        it(`${argument}: ${shape} ${encoding} preserves public rejection without leaking AST occurrences over HTTP`, async () => {
          const nestedVariable = encoding.startsWith('nested');
          const secret = nestedVariable ? nestedVariableSecret : duplicateFieldSecret;
          const object = nestedVariable
            ? '{ nested: { inner: $httpInlineVariable } }'
            : `{ token: "${duplicateFieldSecret}", token: false }`;
          const literal = shape === 'array' ? `[${object}]` : object;
          const definition =
            encoding === 'credential const default'
              ? `($credential: String = ${literal})`
              : nestedVariable
                ? `($httpInlineVariable: String${encoding === 'nested scalar default' ? ` = "${nestedVariableSecret}"` : ''})`
                : '';
          const operation = {
            query: `mutation HttpRejectedOccurrences${definition} {
              saved: updateLlmSetting(${argument}: ${encoding === 'credential const default' ? '$credential' : literal}) ${selection}
            }`,
            ...(encoding === 'nested runtime' ? { variables: { httpInlineVariable: secret } } : {}),
          };
          // Const credential defaults contain literals only; nested Variable references
          // belong to inline arguments and use a runtime value or a scalar default.
          const response = await send([operation, diagnostic], true, 400, 1, '', {
            'x-occurrence-echo': secret,
            'x-occurrence-uri': encodeURIComponent(secret),
          });
          if (!Array.isArray(response)) throw new Error('Expected a batched GraphQL response');
          expect(response[0].data).toBeUndefined();
          expect(response[0].errors).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                message: expect.stringContaining('String cannot represent a non string value'),
                extensions: expect.objectContaining({ code: 'GRAPHQL_VALIDATION_FAILED' }),
              }),
            ])
          );
          // The public error keeps the original literal, or the nested Variable reference.
          expect(response[0].errors?.[0].message).toContain(nestedVariable ? '$httpInlineVariable' : secret);
          expect(response[1].errors?.[0]).toMatchObject({
            message: 'Synthetic HTTP search failure: index unavailable',
            extensions: { code: 'HTTP_SEARCH_FIXTURE_FAILED' },
          });
          expect(mockedMethods(settingResolver).updateLlmSetting).not.toHaveBeenCalled();
          expect(mockedMethods(repository).findSetting).not.toHaveBeenCalled();
          expect(writeSetting).not.toHaveBeenCalled();
          expectProtectedEvent('HttpDiagnostics', 'unrelated');
          expectNoCredentials(envelopes, [secret]);
          for (const event of [...events, ...transactions]) {
            expect(event.request?.headers).toMatchObject({
              'x-occurrence-echo': '[REDACTED]',
              'x-occurrence-uri': '[REDACTED]',
            });
          }
        });
      }
    }
  }

  for (const variable of ['providerCredential', 'searchCredential']) {
    it(`${variable}: SDK-normalized credential cookie names never reach real HTTP envelopes`, async () => {
      // The raw-value assertion needs names outside the SDK's cookie-name filter.
      const label = variable === 'providerCredential' ? 'Provider' : 'Search';
      const secret = `Probe-Mixed-${label}-AbC`;
      const operation = saveOperation('variables');
      operation.variables = { ...operation.variables, [variable]: secret };
      const response = await send([operation, diagnostic], true, 200, 1, '', {
        cookie: `${secret}=fixture-value; Fixture-Flavor=vanilla`,
        'x-cookie-echo': secret,
      });
      if (!Array.isArray(response)) throw new Error('Expected a batched GraphQL response');
      expect(response[0].data?.saved).toBeDefined();
      expect(response[1].errors?.[0].extensions.code).toBe('HTTP_SEARCH_FIXTURE_FAILED');
      expect(writeSetting).toHaveBeenCalledWith(
        expect.objectContaining({ [variable === 'providerCredential' ? 'apiKey' : 'braveApiKey']: secret })
      );
      // Observe actual SDK output before the common boundary, not a manually
      // constructed attribute or the SDK utility's return value.
      const normalized = `probe_mixed_${secret.slice('Probe-Mixed-'.length).replaceAll('-', '_').toLowerCase()}`;
      expect(sdkCookieAttributes).toContainEqual(
        expect.objectContaining({
          [`http.request.header.cookie.${normalized}`]: 'fixture-value',
          'http.request.header.cookie.fixture_flavor': 'vanilla',
        })
      );
      const transaction = transactions.find(event => event.contexts?.trace?.op === 'http.server');
      expect(transaction?.contexts?.trace?.data).toMatchObject({
        'http.request.header.cookie.[REDACTED]': 'fixture-value',
        'http.request.header.cookie.fixture_flavor': 'vanilla',
      });
      expectProtectedEvent('HttpDiagnostics', 'unrelated');
      expectNoCredentials(envelopes, [secret, normalized]);
    });
  }

  it('rejects a runtime variable object with percent-hex property keys without leaking through HTTP envelopes', async () => {
    const operation = saveOperation('variables');
    operation.variables = {
      providerCredential: { [uriProperty]: false },
      searchCredential: braveApiKey,
      diagnosticBag: Object.fromEntries(uriPropertyHexKeys.map(key => [key, 'safe'])),
    };
    const response = await send(operation, true, 400, 1, '', {
      'x-property-echo': encodeURIComponent(uriProperty),
      'x-property-lower': encodeURIComponent(uriProperty).replace(/%[\dA-Fa-f]{2}/g, octet => octet.toLowerCase()),
    });
    expect(response).toMatchObject({ errors: [{ extensions: { code: 'BAD_USER_INPUT' } }] });
    expect(mockedMethods(settingResolver).updateLlmSetting).not.toHaveBeenCalled();
    expect(mockedMethods(repository).findSetting).not.toHaveBeenCalled();
    expect(writeSetting).not.toHaveBeenCalled();
    expectNoCredentials(envelopes, [uriProperty, braveApiKey, environmentKey]);
    expect(events[0].extra?.variables).toEqual({
      providerCredential: '[REDACTED]',
      searchCredential: '[REDACTED]',
      diagnosticBag: { '[REDACTED]': 'safe' },
    });
  });

  for (const encoding of ['variables', 'inline', 'defaults'] as const) {
    for (const saveFirst of [true, false]) {
      it(`${encoding}: identity 이름의 custom header도 batch 순서(${saveFirst ? '저장 먼저' : '오류 먼저'})와 무관하게 error/transaction에서 정제한다`, async () => {
        const fixtureHeaders = {
          type: apiKey,
          event_id: braveApiKey,
          trace_id: encodeURIComponent(apiKey),
          span_id: encodeURI(braveApiKey),
          parent_span_id: new URLSearchParams({ value: apiKey }).toString().slice('value='.length),
          'x-fixture-echo': `${apiKey} ${braveApiKey}`,
        };
        const save = saveOperation(encoding);
        const response = await send(
          saveFirst ? [save, diagnostic] : [diagnostic, save],
          true,
          200,
          1,
          '',
          fixtureHeaders
        );
        if (!Array.isArray(response)) throw new Error('Expected a batched GraphQL response');
        expect(response[saveFirst ? 0 : 1]).toEqual({
          data: { saved: { apiKeyMasked: 'synt...****a71c', braveApiKeyMasked: 'synt...****b92d', model } },
        });
        expect(response[saveFirst ? 1 : 0].errors?.[0].extensions.code).toBe('HTTP_SEARCH_FIXTURE_FAILED');
        expect(writeSetting).toHaveBeenCalledOnce();
        expectProtectedEvent('HttpDiagnostics', 'unrelated');
        const transaction = transactions.find(event => event.contexts?.trace?.op === 'http.server');
        for (const event of [events[0], transaction]) {
          expect(event?.request?.headers).toMatchObject({
            type: '[REDACTED]',
            event_id: '[REDACTED]',
            trace_id: '[REDACTED]',
            span_id: '[REDACTED]',
            parent_span_id: '[REDACTED]',
            'x-fixture-echo': '[REDACTED] [REDACTED]',
            'x-fixture-diagnostic': 'http-fixture',
          });
        }
        // Incoming HTTP cookie attributes have their own cases above; structured
        // cookies and normalizedRequest bags are supplied in the direct hook suite.
        expectNoCredentials(envelopes, [apiKey, braveApiKey, environmentKey]);
      });
    }
  }

  for (const encoding of ['variables', 'inline', 'defaults'] as const) {
    for (const order of ['single', 'save first', 'save last']) {
      it(`${encoding}: ${order} saves without an error and still sends a protected real HTTP transaction`, async () => {
        const save = saveOperation(encoding);
        const response = await post(
          order === 'single' ? save : order === 'save first' ? [save, ready] : [ready, save],
          true,
          200,
          0
        );
        const saved = Array.isArray(response) ? response[order === 'save first' ? 0 : 1] : response;
        expect(Array.isArray(response)).toBe(order !== 'single');
        expect(saved).toEqual({
          data: { saved: { apiKeyMasked: 'synt...****a71c', braveApiKeyMasked: 'synt...****b92d', model } },
        });
        if (Array.isArray(response)) {
          expect(response[order === 'save first' ? 1 : 0]).toEqual({
            data: { diagnosticSuccess: 'HTTP fixture ready' },
          });
        }
        expect(writeSetting).toHaveBeenCalledOnce();
        expect(writeSetting).toHaveBeenCalledWith(expect.objectContaining({ apiKey, braveApiKey }));
        expect(consoleDiagnostics).toEqual([]);
        expect(events).toEqual([]);
      });
    }
    for (const uriEncoding of ['form', 'percent', 'all bytes'] as const) {
      it(`${encoding}: GET ${uriEncoding} is rejected with 405 and never stores encoded credentials`, async () => {
        const operation = saveOperation(encoding);
        const params = {
          query: operation.query,
          ...(operation.variables ? { variables: JSON.stringify(operation.variables) } : {}),
        };
        const encode = (value: string) =>
          uriEncoding === 'all bytes'
            ? [...Buffer.from(value)].map(byte => `%${byte.toString(16).padStart(2, '0')}`).join('')
            : encodeURIComponent(value);
        const search =
          uriEncoding === 'form'
            ? new URLSearchParams(params).toString()
            : Object.entries(params)
                .map(([key, value]) => `${key}=${encode(value)}`)
                .join('&');
        const response = await send(undefined, true, 405, 1, `?${search}`);
        expect(response).toMatchObject({
          errors: [
            {
              message: 'GET requests only support query operations, not mutation operations',
              extensions: { code: 'BAD_REQUEST' },
            },
          ],
        });
        expect(mockedMethods(settingResolver).updateLlmSetting).not.toHaveBeenCalled();
        expect(mockedMethods(repository).findSetting).not.toHaveBeenCalled();
        expect(writeSetting).not.toHaveBeenCalled();
        expect(events[0].request).toMatchObject({ method: 'GET', url: `http://127.0.0.1:${port}/graphql` });
        expect(events[0].request?.query_string).toBeUndefined();
        expect(events[0].extra?.query).toContain('HttpSave');
        // Previously the Node 22 lazy stack accessor was copied without its Error
        // storage: the SDK already had no frames before beforeSend. The error copy
        // must now give the SDK a real redacted data-property stack, not fake frames.
        const sdk = sdkErrorDiagnostics.find(diagnostic => diagnostic.eventId === events[0].event_id);
        expect(sdk?.stack).toContain('requestPipeline.js');
        expect(sdk?.exception?.values?.[0].stacktrace?.frames?.length).toBeGreaterThan(0);
        expect(events[0].exception?.values?.[0].type).toBe('BadRequestError');
        expect(events[0].exception?.values?.[0].stacktrace?.frames?.length).toBeGreaterThan(0);
      });
    }
  }

  for (const variable of ['providerCredential', 'searchCredential']) {
    for (const fixture of coercionCases) {
      it(`GET ${variable}: ${fixture.name} is rejected before coercion and its encoded search never leaves`, async () => {
        const operation = saveOperation('variables');
        const search = new URLSearchParams({
          query: operation.query,
          variables: JSON.stringify({ [variable]: fixture.value }),
        });
        const response = await send(undefined, true, 405, 1, `?${search}`);
        expect(response).toMatchObject({ errors: [{ extensions: { code: 'BAD_REQUEST' } }] });
        expect(mockedMethods(settingResolver).updateLlmSetting).not.toHaveBeenCalled();
        expect(mockedMethods(repository).findSetting).not.toHaveBeenCalled();
        expect(writeSetting).not.toHaveBeenCalled();
        expectNoCredentials(envelopes, fixture.secrets);
        expectNoCredentials(consoleDiagnostics, fixture.secrets);
        expect(events[0].exception?.values?.[0].type).toBe('BadRequestError');
        expect(events[0].exception?.values?.[0].stacktrace?.frames?.length).toBeGreaterThan(0);
      });
    }
  }

  for (const encoding of ['variables', 'inline', 'defaults'] as const) {
    for (const saveFirst of [true, false]) {
      it(`${encoding}: 저장과 별도 실패 operation의 순서(${saveFirst ? '저장 먼저' : '오류 먼저'})와 무관하게 batch 본문 키를 제거한다`, async () => {
        const save = saveOperation(encoding);
        const response = await post(saveFirst ? [save, diagnostic] : [diagnostic, save]);
        expect(Array.isArray(response)).toBe(true);
        if (!Array.isArray(response)) throw new Error('Expected a batched GraphQL response');
        expect(response[saveFirst ? 0 : 1]).toEqual({
          data: {
            saved: {
              apiKeyMasked: 'synt...****a71c',
              braveApiKeyMasked: 'synt...****b92d',
              model,
            },
          },
        });
        expect(response[saveFirst ? 1 : 0].errors).toEqual([
          expect.objectContaining({
            message: 'Synthetic HTTP search failure: index unavailable',
            path: ['unrelated'],
            extensions: expect.objectContaining({ code: 'HTTP_SEARCH_FIXTURE_FAILED' }),
          }),
        ]);
        expect(writeSetting).toHaveBeenCalledOnce();
        expectProtectedEvent('HttpDiagnostics', 'unrelated');
        expect(events[0].exception?.values?.[0].value).toBe('Synthetic HTTP search failure: index unavailable');
        expect(JSON.stringify(events[0])).toContain('HTTP_SEARCH_FIXTURE_FAILED');
        expect(JSON.stringify(events[0])).toContain('retry HTTP index fixture');
      });
    }
  }

  for (const variable of ['providerCredential', 'searchCredential']) {
    it(`fixed HTTP attributes: ${variable} preserves method/path but sanitizes input copies`, async () => {
      const property = `http-property-${randomUUID()}-+/= space`;
      const invalid = saveOperation('variables');
      invalid.variables = { [variable]: { POST: false, graphql: false, [property]: false } };
      waitForSettingConsole('BAD_USER_INPUT');
      const response = (await send([invalid, diagnostic], true, 400, 2, '', {
        'x-fixture-collision': 'POST /graphql',
        'x-transaction-id': `fixture POST /graphql ${property}`,
      })) as Result[];
      expect(response[0].data).toBeUndefined();
      expect(response[0].errors).toEqual([
        expect.objectContaining({
          message: expect.stringContaining('String cannot represent a non string value'),
          extensions: expect.objectContaining({ code: 'BAD_USER_INPUT' }),
        }),
      ]);
      expect(response[0].errors?.[0].message).toContain('POST');
      expect(response[0].errors?.[0].message).toContain('graphql');
      expect(response[0].errors?.[0].message).toContain(property);
      expect(response[1].errors?.[0].extensions.code).toBe('HTTP_SEARCH_FIXTURE_FAILED');
      expect(mockedMethods(settingResolver).updateLlmSetting).not.toHaveBeenCalled();
      expect(mockedMethods(repository).findSetting).not.toHaveBeenCalled();
      expect(writeSetting).not.toHaveBeenCalled();
      for (const event of events) {
        expect(event.transaction).toBe('fixture [REDACTED] /[REDACTED] [REDACTED]');
        expect(event.request?.headers?.['x-fixture-collision']).toBe('[REDACTED] /[REDACTED]');
      }
      const transaction = transactions.find(event => event.contexts?.trace?.op === 'http.server');
      expect(transaction?.contexts?.trace?.data).toMatchObject({
        'http.request.header.x_fixture_collision': '[REDACTED] /[REDACTED]',
        'http.request.header.x_transaction_id': 'fixture [REDACTED] /[REDACTED] [REDACTED]',
      });
      const coercion = events.find(event => String(event.extra?.query).includes('HttpSave'));
      expect(coercion?.exception?.values?.[0].value).not.toContain('POST');
      expect(coercion?.exception?.values?.[0].value).not.toContain('graphql');
      expectLateDiagnosticEvent('BAD_USER_INPUT', [property]);
      // POST/graphql are intentionally present in fixed diagnostics, not secrets
      // whose global absence would be a valid oracle.
      expectNoCredentials(envelopes, [property]);
      expectNoCredentials(consoleDiagnostics, [property]);
    });
  }

  for (const argument of ['apiKey', 'braveApiKey']) {
    it(`same-string collision: ${argument} property names with an exact POST /graphql header keep the real http.server route name`, async () => {
      const property = `collision-property-${randomUUID()}-"quote"-\\slash`;
      // No secret string value: POST/graphql arrive only as rejected property names.
      const invalid = saveOperation('variables');
      invalid.variables = {
        [argument === 'apiKey' ? 'providerCredential' : 'searchCredential']: {
          POST: false,
          graphql: false,
          [property]: false,
        },
      };
      waitForSettingConsole('BAD_USER_INPUT');
      const response = (await send([invalid, diagnostic], true, 400, 2, '', {
        'x-transaction-id': 'POST /graphql',
      })) as Result[];
      expect(response[0].data).toBeUndefined();
      expect(response[0].errors).toEqual([
        expect.objectContaining({
          message: expect.stringContaining('String cannot represent a non string value'),
          extensions: expect.objectContaining({ code: 'BAD_USER_INPUT' }),
        }),
      ]);
      expect(response[0].errors?.[0].message).toContain(property);
      expect(response[1].errors?.[0].extensions.code).toBe('HTTP_SEARCH_FIXTURE_FAILED');
      expect(mockedMethods(settingResolver).updateLlmSetting).not.toHaveBeenCalled();
      expect(mockedMethods(repository).findSetting).not.toHaveBeenCalled();
      expect(writeSetting).not.toHaveBeenCalled();
      // Error events are named from the header copy: input redaction applies.
      for (const event of events) {
        expect(event.transaction).toBe('[REDACTED] /[REDACTED]');
        expect(event.request?.headers?.['x-transaction-id']).toBe('[REDACTED] /[REDACTED]');
      }
      // The real incoming transaction name is request-derived, never the header
      // copy, so it must survive even though the strings are identical.
      const transaction = transactions.find(event => event.contexts?.trace?.op === 'http.server');
      expect(transaction?.transaction).toBe('POST /graphql');
      expect(transaction?.contexts?.trace?.data).toMatchObject({
        'http.request.header.x_transaction_id': '[REDACTED] /[REDACTED]',
      });
      expectLateDiagnosticEvent('BAD_USER_INPUT', [property]);
      expectNoCredentials(envelopes, [property]);
      expectNoCredentials(consoleDiagnostics, [property]);
    });
  }

  it('header-derived transaction: non-sensitive header names the SDK error without replacing the HTTP route', async () => {
    const transactionName = `fixture transaction ${randomUUID()}`;
    await send(diagnostic, true, 200, 1, '', { 'x-transaction-id': transactionName });
    expect(sdkErrorDiagnostics[0].transaction).toBe(transactionName);
    expect(events[0].transaction).toBe(transactionName);
    expect(events[0].request?.headers?.['x-transaction-id']).toBe(transactionName);
    expectProtectedEvent('HttpDiagnostics', 'unrelated');
    expect(mockedMethods(settingResolver).updateLlmSetting).not.toHaveBeenCalled();
    expect(mockedMethods(repository).findSetting).not.toHaveBeenCalled();
    expect(writeSetting).not.toHaveBeenCalled();
  });

  for (const variable of ['providerCredential', 'searchCredential']) {
    for (const order of ['single', 'coercion first', 'coercion last']) {
      it(`header-derived transaction: ${variable}, ${order} protects property-name-only credential copies`, async () => {
        const property = `header-property-${randomUUID()}-"quote"-\\slash-+/= space`;
        const copies = [
          property,
          JSON.stringify(property).slice(1, -1),
          encodeURI(property),
          encodeURIComponent(property),
          new URLSearchParams({ value: property }).toString().slice('value='.length),
        ];
        const transactionName = `fixture transaction ${copies.join(' | ')}`;
        const invalid = saveOperation('variables');
        invalid.variables = { [variable]: { [property]: false } };
        if (order !== 'single') waitForSettingConsole('BAD_USER_INPUT');
        const response = await send(
          order === 'single' ? invalid : order === 'coercion first' ? [invalid, diagnostic] : [diagnostic, invalid],
          true,
          400,
          order === 'single' ? 1 : 2,
          '',
          { 'x-transaction-id': transactionName }
        );
        const rejected = Array.isArray(response) ? response[order === 'coercion first' ? 0 : 1] : response;
        expect(rejected.data).toBeUndefined();
        expect(rejected.errors).toEqual([
          expect.objectContaining({
            message: expect.stringContaining('String cannot represent a non string value'),
            extensions: expect.objectContaining({ code: 'BAD_USER_INPUT' }),
          }),
        ]);
        expect(rejected.errors?.[0].message).toContain(property);
        expect(mockedMethods(settingResolver).updateLlmSetting).not.toHaveBeenCalled();
        expect(mockedMethods(repository).findSetting).not.toHaveBeenCalled();
        expect(writeSetting).not.toHaveBeenCalled();
        expectNoCredentials(envelopes, [property]);
        expectNoCredentials(consoleDiagnostics, [property]);
        for (const event of events) {
          expect(event.transaction).toBe(`fixture transaction ${copies.map(() => '[REDACTED]').join(' | ')}`);
          expect(event.request?.headers?.['x-transaction-id']).toBe(event.transaction);
        }
        const coercion = events.find(event => String(event.extra?.query).includes('HttpSave'));
        expect(coercion).toBeDefined();
        expect(sdkErrorDiagnostics.find(event => event.eventId === coercion?.event_id)?.transaction).toBe(
          coercion?.transaction
        );
        if (order !== 'single') {
          if (!Array.isArray(response)) throw new Error('Expected a batched GraphQL response');
          expect(response[order === 'coercion first' ? 1 : 0].errors?.[0].extensions.code).toBe(
            'HTTP_SEARCH_FIXTURE_FAILED'
          );
          // This operation has no credential arguments. Its actual SDK error still
          // inherits the raw header name before the batch-wide final send hook.
          const unrelated = events.find(event => String(event.extra?.query).includes('HttpDiagnostics'));
          expect(sdkErrorDiagnostics.find(event => event.eventId === unrelated?.event_id)?.transaction).toBe(
            transactionName
          );
          expectLateDiagnosticEvent('BAD_USER_INPUT', [property]);
        }
      });
    }
  }

  it('단건 비민감 오류의 operation, 명시 오류와 HTTP 진단을 유지한다', async () => {
    const response = await post(diagnostic);
    expect(response).toMatchObject({
      errors: [
        expect.objectContaining({ extensions: expect.objectContaining({ code: 'HTTP_SEARCH_FIXTURE_FAILED' }) }),
      ],
    });
    expectProtectedEvent('HttpDiagnostics', 'unrelated');
    expect(writeSetting).not.toHaveBeenCalled();
  });

  it('단건 비민감 오류의 실제 logger 인자는 원문 message 없이 code·path·호출 위치를 남긴다', async () => {
    await post(diagnostic);
    const snapshot = JSON.stringify(consoleDiagnostics);
    expect(snapshot).not.toContain('Synthetic HTTP search failure: index unavailable');
    expect(consoleDiagnostics).toContainEqual([
      '[GraphQL Error]',
      expect.objectContaining({
        code: 'HTTP_SEARCH_FIXTURE_FAILED',
        path: ['unrelated'],
        callSite: expect.stringMatching(/^\s+at HttpDiagnosticResolver\d*\.diagnosticFailure \(.*:\d+:\d+\)?$/),
      }),
    ]);
    // captureException precedes this operation's formatError; its event cannot prove its own log.
  });

  it('단건 기본값 키와 alias의 인가 거절에서도 전체 SDK 이벤트를 보호한다', async () => {
    const response = await post(saveOperation('defaults'), false);
    expect(response).toMatchObject({
      errors: [expect.objectContaining({ message: expect.stringContaining('Access denied') })],
    });
    expectProtectedEvent('HttpSave', 'saved');
    expect(events[0].extra?.query).toContain('[REDACTED]');
    expect(mockedMethods(repository).findSetting).not.toHaveBeenCalled();
    expect(writeSetting).not.toHaveBeenCalled();
  });

  for (const encoding of ['variables', 'inline', 'defaults'] as const) {
    for (const failure of [
      { kind: 'policy', code: 'LLM_API_KEY_NOT_ALLOWED', message: expect.stringContaining('OPEN_ROUTER_API_KEY') },
      { kind: 'read', code: 'LLM_CONFIG_READ_FAILED', message: '저장된 LLM 설정을 읽지 못했습니다.' },
      { kind: 'write', code: 'LLM_SETTING_SAVE_FAILED', message: 'LLM 설정을 저장하지 못했습니다.' },
    ]) {
      for (const order of ['single', 'setting first', 'setting last']) {
        it(`${encoding}: ${failure.kind}, ${order} retains explicit errors and safe tracing`, async () => {
          if (failure.kind === 'policy') vi.stubEnv('OPEN_ROUTER_API_KEY', apiKey);
          if (failure.kind === 'read')
            mockedMethods(repository).findSetting.mockRejectedValueOnce(
              new Error(`read failed ${apiKey},${braveApiKey}`)
            );
          if (failure.kind === 'write')
            vi.mocked(writeSetting).mockRejectedValueOnce(
              new Error(`Failed query: insert llm_settings params ${apiKey},${braveApiKey}`)
            );
          if (order !== 'single') waitForSettingConsole(failure.code);
          const setting = saveOperation(encoding);
          const response = await post(
            order === 'single' ? setting : order === 'setting first' ? [setting, diagnostic] : [diagnostic, setting],
            true,
            200,
            order === 'single' ? 1 : 2
          );
          expect(Array.isArray(response)).toBe(order !== 'single');
          const failedSetting = Array.isArray(response) ? response[order === 'setting first' ? 0 : 1] : response;
          expect(failedSetting).toMatchObject({
            data: null,
            errors: [{ message: failure.message, path: ['saved'], extensions: { code: failure.code } }],
          });
          if (Array.isArray(response)) {
            expect(response[order === 'setting first' ? 1 : 0].errors).toEqual([
              expect.objectContaining({ extensions: expect.objectContaining({ code: 'HTTP_SEARCH_FIXTURE_FAILED' }) }),
            ]);
          }
          expect(mockedMethods(settingResolver).updateLlmSetting).toHaveBeenCalledOnce();
          expect(mockedMethods(repository).findSetting).toHaveBeenCalledOnce();
          if (failure.kind === 'write') expect(writeSetting).toHaveBeenCalledOnce();
          else expect(writeSetting).not.toHaveBeenCalled();
          const settingEvent = events.find(event => String(event.extra?.query).includes('HttpSave'));
          expect(settingEvent).toBeDefined();
          expect(settingEvent?.exception?.values?.[0].value).toEqual(failure.message);
          expect(settingEvent?.extra?.query).toContain('[REDACTED]');
          expect(settingEvent?.breadcrumbs).toContainEqual(
            expect.objectContaining({ category: 'query-path', message: 'saved' })
          );
          expectNoCredentials(events, [apiKey, braveApiKey, environmentKey]);
          expectNoCredentials(envelopes, [apiKey, braveApiKey, environmentKey]);
          if (order !== 'single') {
            expectLateDiagnosticEvent(failure.code, [apiKey, braveApiKey, environmentKey], ['saved']);
          }
        });
      }
    }
  }

  for (const variable of ['providerCredential', 'searchCredential']) {
    for (const fixture of coercionCases) {
      for (const order of ['single', 'coercion first', 'coercion last']) {
        it(`${variable}: ${fixture.name}, ${order} preserves HTTP 400 without sending rejected credentials`, async () => {
          const invalid = saveOperation('variables');
          invalid.variables = { [variable]: fixture.value };
          const body =
            order === 'single' ? invalid : order === 'coercion first' ? [invalid, diagnostic] : [diagnostic, invalid];
          if (order !== 'single') waitForSettingConsole('BAD_USER_INPUT');
          const response = await post(body, true, 400, order === 'single' ? 1 : 2);
          const rejected = Array.isArray(response) ? response[order === 'coercion first' ? 0 : 1] : response;
          expect(rejected.data).toBeUndefined();
          expect(rejected.errors).toEqual([
            expect.objectContaining({
              message: expect.stringContaining('String cannot represent a non string value'),
              extensions: expect.objectContaining({ code: 'BAD_USER_INPUT' }),
            }),
          ]);
          for (const echo of fixture.echoed) expect(rejected.errors?.[0].message).toContain(echo);
          expect(mockedMethods(settingResolver).updateLlmSetting).not.toHaveBeenCalled();
          expect(mockedMethods(repository).findSetting).not.toHaveBeenCalled();
          expect(writeSetting).not.toHaveBeenCalled();
          expect(consoleDiagnostics).toContainEqual([
            '[GraphQL Error]',
            expect.objectContaining({
              code: 'BAD_USER_INPUT',
              callSite: expect.stringMatching(/^\s+at .*graphql[/\\]type[/\\]scalars\.js:\d+:\d+\)?$/),
              locations: expect.arrayContaining([
                expect.objectContaining({ line: expect.any(Number), column: expect.any(Number) }),
              ]),
            }),
          ]);
          const serialized = JSON.stringify(events);
          expectNoCredentials(envelopes, [apiKey, braveApiKey, ...fixture.secrets]);
          for (const secret of [apiKey, braveApiKey, ...fixture.secrets]) {
            expect(serialized).not.toContain(secret);
            expect(serialized).not.toContain(JSON.stringify(secret).slice(1, -1));
            expect(serialized).not.toContain(JSON.stringify(JSON.stringify(secret).slice(1, -1)).slice(1, -1));
          }
          for (const event of events) {
            expect(event.request?.data).toBeUndefined();
            expect(event.sdkProcessingMetadata?.normalizedRequest?.data).toBeUndefined();
            expect(event.request).toMatchObject({
              method: 'POST',
              url: `http://127.0.0.1:${port}/graphql`,
              headers: expect.objectContaining({ 'x-fixture-diagnostic': 'http-fixture' }),
            });
            expect(event.tags?.kind).toBe('mutation');
            expect(event.exception?.values?.[0].stacktrace?.frames?.length).toBeGreaterThan(0);
          }
          const coercionEvent = events.find(event => String(event.extra?.query).includes('HttpSave'));
          expect(coercionEvent?.extra?.variables).toEqual({ [variable]: '[REDACTED]' });
          expect(coercionEvent?.exception?.values?.[0].value).toContain('String cannot represent a non string value');
          // Only the input-bearing error message must lose these property names;
          // the SDK's type/event_id/trace_id/span_id fields must remain usable.
          expect(coercionEvent?.exception?.values?.[0].value).not.toMatch(/\b(?:type|id)\s*:/);
          expect(JSON.stringify(coercionEvent)).toContain('BAD_USER_INPUT');
          const consoleSnapshot = JSON.stringify(consoleDiagnostics);
          for (const secret of [apiKey, braveApiKey, ...fixture.secrets]) {
            expect(consoleSnapshot).not.toContain(secret);
            expect(consoleSnapshot).not.toContain(JSON.stringify(secret).slice(1, -1));
            expect(consoleSnapshot).not.toContain(JSON.stringify(JSON.stringify(secret).slice(1, -1)).slice(1, -1));
          }
          expect(consoleSnapshot).not.toContain('String cannot represent a non string value');
          expect(consoleSnapshot).toContain('BAD_USER_INPUT');
          if (order !== 'single') {
            expect(Array.isArray(response)).toBe(true);
            if (!Array.isArray(response)) throw new Error('Expected a batched GraphQL response');
            expect(response[order === 'coercion first' ? 1 : 0].errors).toEqual([
              expect.objectContaining({ extensions: expect.objectContaining({ code: 'HTTP_SEARCH_FIXTURE_FAILED' }) }),
            ]);
            expectLateDiagnosticEvent('BAD_USER_INPUT', [apiKey, braveApiKey, ...fixture.secrets]);
          }
        });
      }
    }
  }
});
