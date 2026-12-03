import * as Sentry from '@sentry/aws-serverless';
import { expect, it, vi } from 'vitest';
import { channel } from 'node:diagnostics_channel';

vi.mock('../src/config/environment', () => ({ RUNNING_ENV: 'test' }));
vi.mock('@sentry/aws-serverless', async importOriginal => ({
  ...(await importOriginal<typeof Sentry>()),
  init: vi.fn(),
}));

it('Brave 검색어를 fetch breadcrumb와 span으로 전송하지 않는다', async () => {
  await import('../src/config/sentry');
  const sdk = await vi.importActual<typeof Sentry>('@sentry/aws-serverless');
  const events: Sentry.Event[] = [];
  sdk.init({
    ...vi.mocked(Sentry.init).mock.calls[0]![0],
    dsn: 'https://fixture@telemetry.invalid/1',
    integrations: vi.mocked(Sentry.init).mock.calls[0]![0]?.integrations,
    defaultIntegrations: false,
    tracesSampleRate: 1,
    profilesSampleRate: 0,
    transport: () => ({
      async send(envelope: Sentry.Envelope) {
        for (const [header, payload] of envelope[1]) {
          if (header.type === 'event' || header.type === 'transaction') events.push(payload as Sentry.Event);
        }
        return {};
      },
      flush: async () => true,
    }),
  });
  const publish = (origin: string, path: string) => {
    const request = { origin, path, method: 'GET', headers: [], addHeader() {} };
    channel('undici:request:create').publish({ request });
    channel('undici:request:headers').publish({ request, response: { statusCode: 200, headers: [] } });
    channel('undici:request:trailers').publish({ request, trailers: [] });
  };
  try {
    await sdk.startSpan({ name: 'search telemetry fixture' }, async () => {
      publish('https://api.search.brave.com', '/res/v1/web/search?q=private-reviewed-question');
      publish('https://fixture.invalid', '/visible-control');
      sdk.captureException(new Error('synthetic fixture error'));
    });
    await sdk.flush(2000);
    expect(events.some(event => event.type === 'transaction')).toBe(true);
    expect(events.some(event => event.exception?.values?.[0]?.value === 'synthetic fixture error')).toBe(true);
    expect(events.some(event => JSON.stringify(event.breadcrumbs ?? []).includes('/visible-control'))).toBe(true);
    expect(events.some(event => JSON.stringify(event.spans ?? []).includes('/visible-control'))).toBe(true);
    expect(JSON.stringify(events)).not.toContain('private-reviewed-question');
  } finally {
    await sdk.close(2000);
  }
});
