import 'reflect-metadata';
import { AuthRole, createAuthChecker, createServer, type GraphQLContext } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres, { type Sql } from 'postgres';
import { Container } from 'typedi';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';
import { ProductContentSyncRegistrarToken } from '../../../libs/products/datasource/src/repositories/productContentSync';
import { registerProductContentSync } from '../src/adapters/PostgresqlProductContentSync';
import { PostgresqlProductDiscontinuationNotices } from '../src/adapters/PostgresqlProductDiscontinuationNotices';
import { PostgresqlProductVisibility } from '../src/adapters/PostgresqlProductVisibility';
import { ProductDiscontinuationNoticeResolver } from '../src/app/graphql/ProductDiscontinuationNotice.resolver';

const url = process.env.DISCONTINUATION_NOTICE_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const productId = (value: string) => value.padStart(26, '0');

const pausedId = productId('paused');
const successorId = productId('successor');
const publicAlternativeId = productId('alternative-public');
const pausedAlternativeId = productId('alternative-paused');
const unpublishedId = productId('unpublished');
const repausedId = productId('repaused');

const notice = {
  name: '종료 서비스 공개 이름',
  endedOn: '2026-11-30',
  officialUrl: 'https://example.com/discontinued',
  successorSlug: 'successor',
};

const publicNoticeQuery = `
  query PublicDiscontinuationNotice($slug: String!) {
    productDiscontinuationNotice(slug: $slug) {
      name
      endedOn
      officialUrl
      successor { slug name }
      alternatives { slug name }
    }
  }
`;

const noticeSearchQuery = `
  query NoticeSearch($query: String!) {
    searchProductDiscontinuationNotices(query: $query) { slug name }
  }
`;

const adminNoticeQuery = `
  query AdminNotice($slug: String!) {
    adminProductDiscontinuationNotice(slug: $slug) { productId version published canPublish canWithdraw notice { name } }
  }
`;

const publishMutation = `
  mutation PublishNotice($productId: ID!, $expectedVersion: String!, $notice: PublishDiscontinuationNoticeInput!) {
    publishAdminProductDiscontinuationNotice(productId: $productId, expectedVersion: $expectedVersion, notice: $notice) {
      published
      version
      notice { name }
    }
  }
`;

const withdrawMutation = `
  mutation WithdrawNotice($productId: ID!, $expectedVersion: String!) {
    withdrawAdminProductDiscontinuationNotice(productId: $productId, expectedVersion: $expectedVersion) {
      published
      version
    }
  }
`;

suite('종료 안내의 공개·철회 경계', () => {
  let client: Sql;
  let server: ReturnType<typeof createServer>;
  let visibility: PostgresqlProductVisibility;

  beforeAll(async () => {
    const target = new URL(url!);
    if (
      !['localhost', '127.0.0.1'].includes(target.hostname) ||
      target.pathname !== '/darun_discontinuation_notices' ||
      !['postgres:', 'postgresql:'].includes(target.protocol) ||
      target.search ||
      target.hash
    ) {
      throw new Error('Requires isolated local darun_discontinuation_notices database');
    }
    vi.stubEnv('PRODUCT_VISIBILITY_WRITES_ENABLED', 'true');
    client = postgres(url!, { max: 2, connect_timeout: 5 });
    await migrate(drizzle(client), { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    const fixtures = [pausedId, successorId, publicAlternativeId, pausedAlternativeId, unpublishedId, repausedId];
    await client`delete from product_content_sync_intents where product_id in ${client(fixtures)}`;
    await client`delete from product_visibility_changes where product_id in ${client(fixtures)}`;
    await client`delete from alternative_products where product_id in ${client(fixtures)}`;
    await client`delete from products where id in ${client(fixtures)}`;
    await client`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused) values
      (${pausedId}, 'paused', '원래 상품 이름', '', '', now(), true),
      (${successorId}, 'successor', '후속 상품', '', '', now(), false),
      (${publicAlternativeId}, 'alternative-public', '공개 대안', '', '', now(), false),
      (${pausedAlternativeId}, 'alternative-paused', '중지된 대안', '', '', now(), true),
      (${unpublishedId}, 'unpublished', '미발행 상품', '', '', null, false),
      (${repausedId}, 'repaused', '다시 중지된 상품', '', '', now(), false)`;
    await client`insert into product_visibility_changes (product_id, request_id, expected_revision, applied_revision, visible, editor_id) values
      (${pausedId}, 'pause-episode', 0, 1, false, 'fixture-admin'),
      (${pausedAlternativeId}, 'pause-alternative', 0, 1, false, 'fixture-admin')`;
    await client`insert into alternative_products (id, product_id, alternative_product_id, description_version) values
      (${productId('relation-public')}, ${pausedId}, ${publicAlternativeId}, 0),
      (${productId('relation-paused')}, ${pausedId}, ${pausedAlternativeId}, 0)`;
    const db = drizzle(client);
    Container.set(ProductContentSyncRegistrarToken, { register: registerProductContentSync });
    visibility = new PostgresqlProductVisibility(db);
    const resolver = new ProductDiscontinuationNoticeResolver(new PostgresqlProductDiscontinuationNotices(db));
    server = createServer({
      options: {
        resolvers: [ProductDiscontinuationNoticeResolver],
        authChecker: createAuthChecker(),
        container: { get: target => (target === ProductDiscontinuationNoticeResolver ? resolver : undefined) },
      },
      config: { playground: false },
    });
  }, 30_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    Container.remove(ProductContentSyncRegistrarToken);
    await server?.stop();
    await client?.end({ timeout: 5 });
  });

  function contextValue(admin = true): GraphQLContext {
    return {
      requestId: 'fixture',
      getUserId: async () => (admin ? 'fixture-admin' : undefined),
      getUserIdOrThrow: async () => 'fixture-admin',
      getRoles: async () => (admin ? [AuthRole.Admin] : []),
    };
  }

  async function execute(query: string, variables: Record<string, unknown>, admin = true) {
    const result = await server.executeOperation({ query, variables }, { contextValue: contextValue(admin) });
    if (result.body.kind !== 'single') throw new Error('Expected one GraphQL result');
    return result.body.singleResult;
  }

  async function readPublic(slug: string, query: string) {
    const detail = await execute(publicNoticeQuery, { slug }, false);
    const search = await execute(noticeSearchQuery, { query }, false);
    expect(detail.errors).toBeUndefined();
    expect(search.errors).toBeUndefined();
    return {
      detail: detail.data?.productDiscontinuationNotice,
      matches: search.data?.searchProductDiscontinuationNotices,
    };
  }

  async function adminState(slug: string) {
    const result = await execute(adminNoticeQuery, { slug });
    return result.data?.adminProductDiscontinuationNotice as {
      productId: string;
      version: string;
      published: boolean;
      canPublish: boolean;
      canWithdraw: boolean;
    } | null;
  }

  it('명시적으로 공개한 안내만 익명 주소와 띄어쓰기가 다른 이름 검색에도 표시하고 철회하면 숨긴다', async () => {
    expect(await readPublic('paused', '종료 서비스')).toEqual({ detail: null, matches: [] });
    const before = await adminState('paused');
    expect(before).toMatchObject({ published: false, canPublish: true, canWithdraw: false });
    const denied = await execute(
      publishMutation,
      { productId: pausedId, expectedVersion: before!.version, notice },
      false
    );
    expect(denied.errors?.[0]?.extensions?.code).toBe('UNAUTHORIZED');
    expect(await readPublic('paused', '종료 서비스')).toEqual({ detail: null, matches: [] });
    const published = await execute(publishMutation, {
      productId: pausedId,
      expectedVersion: before!.version,
      notice,
    });
    expect(published.errors).toBeUndefined();

    // The approved snapshot stays the published name even after the product itself is renamed.
    await client`update products set name = '바뀐 상품 이름' where id = ${pausedId}`;

    expect((await execute(publicNoticeQuery, { slug: 'paused' })).data).toEqual({
      productDiscontinuationNotice: {
        name: notice.name,
        endedOn: notice.endedOn,
        officialUrl: notice.officialUrl,
        successor: { slug: 'successor', name: '후속 상품' },
        alternatives: [{ slug: 'alternative-public', name: '공개 대안' }],
      },
    });
    expect((await execute(noticeSearchQuery, { query: '종료 서비스' })).data).toEqual({
      searchProductDiscontinuationNotices: [{ slug: 'paused', name: notice.name }],
    });
    for (const query of ['종료서비스', '종료  서비스', '종료 서비스공개이름']) {
      expect((await execute(noticeSearchQuery, { query })).data, query).toEqual({
        searchProductDiscontinuationNotices: [{ slug: 'paused', name: notice.name }],
      });
    }
    for (const query of ['서비스 종료', '종료%이름', '종료_서비스']) {
      expect((await execute(noticeSearchQuery, { query })).data, query).toEqual({
        searchProductDiscontinuationNotices: [],
      });
    }
    expect((await execute(noticeSearchQuery, { query: '바뀐 상품 이름' })).data).toEqual({
      searchProductDiscontinuationNotices: [],
    });

    await client`update products set visibility_paused = true where id = ${successorId}`;
    try {
      expect((await execute(publicNoticeQuery, { slug: 'paused' })).data).toEqual({
        productDiscontinuationNotice: {
          name: notice.name,
          endedOn: notice.endedOn,
          officialUrl: notice.officialUrl,
          successor: null,
          alternatives: [{ slug: 'alternative-public', name: '공개 대안' }],
        },
      });
    } finally {
      await client`update products set visibility_paused = false where id = ${successorId}`;
    }
    const state = await adminState('paused');
    const withdrawal = { productId: pausedId, expectedVersion: state!.version };
    expect((await execute(withdrawMutation, withdrawal, false)).errors?.[0]?.extensions?.code).toBe('UNAUTHORIZED');
    expect((await readPublic('paused', '종료 서비스')).matches).toEqual([{ slug: 'paused', name: notice.name }]);
    expect((await execute(withdrawMutation, withdrawal)).errors).toBeUndefined();
    expect(await readPublic('paused', '종료 서비스')).toEqual({ detail: null, matches: [] });
    expect((await execute(publishMutation, { ...withdrawal, notice })).errors?.[0]?.extensions?.code).toBe(
      'DISCONTINUATION_NOTICE_STALE'
    );
    expect(await readPublic('paused', '종료 서비스')).toEqual({ detail: null, matches: [] });
  });

  it('재개 후 다시 중지된 상품의 안내는 되살아나지 않고 오래된 요청도 되살리지 못한다', async () => {
    const changeVisibility = (visible: boolean, expectedRevision: bigint) =>
      visibility.change({
        productId: repausedId,
        editorId: 'fixture-admin',
        reason: null,
        visible,
        expectedRevision,
        requestId: `visibility-${expectedRevision}`,
      });
    await changeVisibility(false, BigInt(0));
    const state = await adminState('repaused');
    const details = { ...notice, name: '이전 중지 회차 안내', successorSlug: null };
    const request = { productId: repausedId, expectedVersion: state!.version, notice: details };
    expect((await execute(publishMutation, request)).errors).toBeUndefined();
    expect(await readPublic('repaused', '이전 중지')).toEqual({
      detail: {
        name: details.name,
        endedOn: details.endedOn,
        officialUrl: details.officialUrl,
        successor: null,
        alternatives: [],
      },
      matches: [{ slug: 'repaused', name: details.name }],
    });
    const previous = await adminState('repaused');

    await changeVisibility(true, BigInt(1));
    expect(await readPublic('repaused', '이전 중지')).toEqual({ detail: null, matches: [] });
    await changeVisibility(false, BigInt(2));
    expect(await readPublic('repaused', '이전 중지')).toEqual({ detail: null, matches: [] });
    expect(
      (await execute(publishMutation, { ...request, expectedVersion: previous!.version })).errors?.[0]?.extensions?.code
    ).toBe('DISCONTINUATION_NOTICE_STALE');
    expect(await readPublic('repaused', '이전 중지')).toEqual({ detail: null, matches: [] });
  });

  it('발행 이력이 없는 상품에는 안내를 공개할 수 없다', async () => {
    const state = await adminState('unpublished');
    expect(state).toMatchObject({ published: false, canPublish: false });
    const rejected = await execute(publishMutation, {
      productId: unpublishedId,
      expectedVersion: state!.version,
      notice,
    });
    expect(rejected.errors?.[0]?.extensions?.code).toBe('DISCONTINUATION_NOTICE_UNAVAILABLE');
    expect((await execute(publicNoticeQuery, { slug: 'unpublished' })).data).toEqual({
      productDiscontinuationNotice: null,
    });
  });

  it('공지 주소·종료일·후속 제품이 올바르지 않으면 공개하지 않는다', async () => {
    const state = await adminState('alternative-paused');
    const publish = (input: Record<string, unknown>) =>
      execute(publishMutation, {
        productId: pausedAlternativeId,
        expectedVersion: state!.version,
        notice: { ...notice, ...input },
      });
    expect((await publish({ officialUrl: 'javascript:alert(1)' })).errors?.[0]?.extensions?.code).toBe(
      'BAD_USER_INPUT'
    );
    expect((await publish({ endedOn: '2026-02-30' })).errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
    expect((await publish({ successorSlug: 'alternative-paused' })).errors?.[0]?.extensions?.code).toBe(
      'DISCONTINUATION_SUCCESSOR_NOT_PUBLIC'
    );
    expect((await publish({ successorSlug: 'unpublished' })).errors?.[0]?.extensions?.code).toBe(
      'DISCONTINUATION_SUCCESSOR_NOT_PUBLIC'
    );
    expect(await readPublic('alternative-paused', '종료 서비스')).toEqual({ detail: null, matches: [] });
  });
});
