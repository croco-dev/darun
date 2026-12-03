import 'reflect-metadata';
import { PostgresqlProductLinkChecks, ProductLinkCheckStatus } from '@darun/products-datasource';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { AdminProductLinkChecksResolver } from '../src/app/graphql/AdminProductLinkChecks.resolver';

const { probe } = vi.hoisted(() => ({ probe: vi.fn() }));
vi.mock('../src/adapters/checkProductLink', () => ({ checkProductLink: probe }));

const url = process.env['PRODUCT_LINK_CHECKS_TEST_DATABASE_URL'];
const productId = 'link-check-product';
const linkId = 'link-check-target';
const beforeUrl = 'https://before.example/old';
const afterUrl = 'https://after.example/new';
const mutation = `mutation ($productId: ID!, $linkId: ID!, $requestId: ID!) {
  checkAdminProductLink(productId: $productId, linkId: $linkId, requestId: $requestId)
}`;
const query = `query ($productId: ID!) {
  adminProductLinkChecks(productId: $productId) {
    linkId state observation { checkedAt checkedUrl status httpStatus redirectHost }
    previousObservation { checkedAt checkedUrl status httpStatus }
  }
}`;

describe.skipIf(!url)('admin link checks through Apollo and PostgreSQL', () => {
  let sql: ReturnType<typeof postgres>;
  let concurrentSql: ReturnType<typeof postgres>;
  let checks: PostgresqlProductLinkChecks;
  let server: ReturnType<typeof createServer>;

  beforeAll(async () => {
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_product_link_checks') {
      throw new Error('Requires isolated local darun_product_link_checks database');
    }
    sql = postgres(url!, { connect_timeout: 5, connection: { application_name: 'darun_product_link_check_claim' } });
    concurrentSql = postgres(url!, { connect_timeout: 5 });
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    checks = new PostgresqlProductLinkChecks(db);
    const resolver = new AdminProductLinkChecksResolver(checks);
    server = createServer({
      options: {
        resolvers: [AdminProductLinkChecksResolver],
        container: { get: () => resolver },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 30_000);

  beforeEach(async () => {
    probe.mockReset();
    await sql`delete from product_links`;
    await sql`delete from products`;
    await sql`insert into products (id, slug, name, summary, description, logo_url, content_revision)
      values (${productId}, 'link-check-fixture', 'fixture', '', '', '', 3)`;
    await sql`insert into product_links (id, product_id, title, link, display_link, icon_url, is_designated_primary)
      values (${linkId}, ${productId}, 'fixture', ${beforeUrl}, 'fixture', '', true)`;
  });

  afterAll(async () => {
    await server?.stop();
    await concurrentSql?.end({ timeout: 5 });
    await sql?.end({ timeout: 5 });
  });

  async function run(operation: string, variables: Record<string, unknown>, roles: AuthRole[] = [AuthRole.Admin]) {
    const response = await server.executeOperation(
      { query: operation, variables },
      {
        contextValue: { getRoles: async () => roles, getUserIdOrThrow: async () => 'fixture-admin' },
      }
    );
    if (response.body.kind !== 'single') throw new Error('Expected single GraphQL result');
    return response.body.singleResult;
  }

  const read = () => run(query, { productId });
  const start = (requestId = randomUUID()) => run(mutation, { productId, linkId, requestId });

  it('authorizes both operations and refuses a link outside the named product', async () => {
    const variables = { productId, linkId, requestId: randomUUID() };
    expect((await run(query, { productId }, [])).errors).toHaveLength(1);
    expect((await run(mutation, variables, [])).errors).toHaveLength(1);
    const foreign = await run(mutation, { ...variables, productId: 'different-product' });
    expect(foreign.errors?.[0]?.extensions['code']).toBe('NOT_FOUND');
    expect(probe).not.toHaveBeenCalled();
    expect(await sql`select * from product_link_checks`).toHaveLength(0);
  });

  it('checks once across concurrent calls and replay, records the checked URL across a link edit, and leaves content alone', async () => {
    let completeProbe: (outcome: { status: string; httpStatus: number }) => void = () => undefined;
    probe.mockImplementation(
      () =>
        new Promise(resolve => {
          completeProbe = resolve;
        })
    );
    expect((await read()).data).toMatchObject({
      adminProductLinkChecks: [{ linkId, state: 'Idle', observation: null }],
    });

    const requestId = randomUUID();
    const running = start(requestId);
    try {
      await vi.waitFor(() => expect(probe).toHaveBeenCalledExactlyOnceWith(beforeUrl, expect.any(Number)));
      expect((await start()).data).toEqual({ checkAdminProductLink: true });
      expect((await read()).data).toMatchObject({
        adminProductLinkChecks: [{ state: 'InProgress', observation: null }],
      });
      await concurrentSql`update product_links set link = ${afterUrl} where id = ${linkId}`;
    } finally {
      completeProbe({ status: 'ClientError', httpStatus: 404 });
    }
    expect((await running).data).toEqual({ checkAdminProductLink: true });
    expect((await start(requestId)).data).toEqual({ checkAdminProductLink: true });
    expect(probe).toHaveBeenCalledOnce();
    expect((await read()).data).toMatchObject({
      adminProductLinkChecks: [
        { state: 'Idle', observation: { checkedUrl: beforeUrl, status: 'ClientError', httpStatus: 404 } },
      ],
    });
    expect(await sql`select observation->>'checkedUrlHash' as hash from product_link_checks`).toEqual([
      { hash: createHash('sha256').update(beforeUrl).digest('hex') },
    ]);
    expect(await sql`select link, is_designated_primary from product_links`).toEqual([
      { link: afterUrl, is_designated_primary: true },
    ]);
    expect(await sql`select content_revision from products`).toEqual([{ content_revision: '3' }]);
    expect(await sql`select * from product_content_sync_intents`).toHaveLength(0);
    expect(await sql`select * from translation_jobs`).toHaveLength(0);
  });

  it('keeps the prior observation through expiration and rejects an older lease completion', async () => {
    probe.mockResolvedValue({ status: 'Success', httpStatus: 204 });
    expect((await start()).data).toEqual({ checkAdminProductLink: true });
    const interrupted = await checks.claim(productId, linkId, randomUUID());
    if (interrupted.kind !== 'claimed') throw new Error('Expected an acquired lease');
    await concurrentSql`update product_link_checks set lease_until = clock_timestamp() - interval '1 second'`;
    expect((await read()).data).toMatchObject({
      adminProductLinkChecks: [{ state: 'Unconfirmed', observation: { status: 'Success' } }],
    });
    let completeProbe: (outcome: { status: string; httpStatus: number }) => void = () => undefined;
    probe.mockImplementation(
      () =>
        new Promise(resolve => {
          completeProbe = resolve;
        })
    );
    const replacement = start();
    try {
      await vi.waitFor(() => expect(probe).toHaveBeenCalledTimes(2));
      await checks.complete(linkId, interrupted.leaseToken, interrupted.url, {
        status: ProductLinkCheckStatus.Timeout,
      });
      expect((await read()).data).toMatchObject({
        adminProductLinkChecks: [{ state: 'InProgress', observation: { status: 'Success' } }],
      });
    } finally {
      completeProbe({ status: 'ServerError', httpStatus: 503 });
    }
    expect((await replacement).data).toEqual({ checkAdminProductLink: true });
    expect((await read()).data).toMatchObject({
      adminProductLinkChecks: [{ state: 'Idle', observation: { status: 'ServerError', httpStatus: 503 } }],
    });
  });

  it('serializes two claims started before a first observation can be committed', async () => {
    let completeProbe: (outcome: { status: string; httpStatus: number }) => void = () => undefined;
    const pausedProbe = new Promise(resolve => {
      completeProbe = resolve;
    });
    probe.mockReturnValue(pausedProbe);
    const requests: ReturnType<typeof start>[] = [];
    let returned = 0;
    const begin = () =>
      start().finally(() => {
        returned++;
      });
    try {
      await concurrentSql.begin(async tx => {
        await tx`select id from product_links where id = ${linkId} for update`;
        requests.push(begin(), begin());
        await vi.waitFor(async () => {
          await tx`select pg_stat_clear_snapshot()`;
          expect(
            await tx`select pid from pg_stat_activity
            where application_name = 'darun_product_link_check_claim' and wait_event_type = 'Lock'`
          ).toHaveLength(2);
        });
      });
      await vi.waitFor(() => expect(returned).toBe(1));
      expect(probe).toHaveBeenCalledOnce();
    } finally {
      completeProbe({ status: 'Success', httpStatus: 204 });
    }
    const results = await Promise.all(requests);
    expect(results.map(result => result.data)).toEqual([
      { checkAdminProductLink: true },
      { checkAdminProductLink: true },
    ]);
    expect(probe).toHaveBeenCalledOnce();
  });

  it('records repeated timeouts while retaining the last observed response', async () => {
    probe.mockResolvedValueOnce({ status: 'Success', httpStatus: 204 }).mockResolvedValue({ status: 'Timeout' });
    expect((await start()).data).toEqual({ checkAdminProductLink: true });
    expect((await start()).data).toEqual({ checkAdminProductLink: true });
    expect((await start()).data).toEqual({ checkAdminProductLink: true });
    expect((await read()).data).toMatchObject({
      adminProductLinkChecks: [
        {
          state: 'Idle',
          observation: { status: 'Timeout', checkedUrl: beforeUrl },
          previousObservation: { status: 'Success', httpStatus: 204, checkedUrl: beforeUrl },
        },
      ],
    });
  });

  it('bounds a conflicting link edit lock and rolls back the failed claim', async () => {
    await concurrentSql.begin(async tx => {
      await tx`select id from product_links where id = ${linkId} for update`;
      expect((await start()).errors?.[0]?.extensions['code']).toBe('LINK_CHECK_START_FAILED');
    });
    expect(probe).not.toHaveBeenCalled();
    expect(await sql`select * from product_link_checks`).toHaveLength(0);
  });
});
