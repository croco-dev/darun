import 'reflect-metadata';
import type { ApolloServer } from '@apollo/server';
import { PostgresqlProductFeatureReleases } from '@darun/products-datasource';
import { PostgresqlTranslationRepository } from '@darun/translation-datasource';
import { TranslationService, computeSourceHash } from '@darun/translation-domain';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';
import { FeatureReleaseResolver } from '../src/app/graphql/FeatureRelease.resolver';

const url = process.env['FEATURE_RELEASES_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;
const fields = 'featureId featureName productName productSlug releasedOn summary sourceUrl';
const recentQuery = `query ($after: String) { recentFeatureReleases(after: $after) { items { ${fields} } nextCursor } }`;
const findQuery = `query ($featureId: ID!) { featureRelease(featureId: $featureId) { ${fields} } }`;
const saveMutation = `mutation ($featureId: ID!, $input: FeatureReleaseInput, $expectedVersion: String) {
  saveFeatureRelease(featureId: $featureId, input: $input, expectedVersion: $expectedVersion)
}`;
const saveWithoutInput = `mutation ($featureId: ID!) { saveFeatureRelease(featureId: $featureId) }`;
const validInput = {
  releasedOn: '2026-01-05',
  summary: 'CSV 내보내기를 정식 출시했습니다.',
  sourceUrl: 'https://example.com/releases/2026-01-05',
  confirmed: true,
};
const aliceRelease = {
  featureId: 'alice',
  featureName: 'CSV 내보내기',
  productName: '달룬',
  productSlug: 'prod',
  releasedOn: '2026-01-05',
  summary: 'CSV 내보내기를 정식 출시했습니다.',
  sourceUrl: 'https://example.com/releases/2026-01-05',
};

suite('기능 정식 출시의 GraphQL 및 PostgreSQL 계약', () => {
  let sql: postgres.Sql;
  let server: ApolloServer;

  beforeAll(async () => {
    vi.stubEnv('CURSOR_SIGNATURE_SECRET', 'feature-release-tests');
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_feature_releases' || target.search) {
      throw new Error('Requires isolated local darun_feature_releases database');
    }
    sql = postgres(url!, { connect_timeout: 5, max: 5 });
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    const resolver = new FeatureReleaseResolver(
      new PostgresqlProductFeatureReleases(db),
      new TranslationService(new PostgresqlTranslationRepository(db))
    );
    server = createServer({
      options: {
        resolvers: [FeatureReleaseResolver],
        container: { get: () => resolver },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 30000);

  beforeEach(async () => {
    await sql`delete from product_feature_releases`;
    await sql`delete from product_features`;
    await sql`delete from products`;
    await sql`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused) values
      ('prod', 'prod', '달룬', '', '', now(), false),
      ('draft', 'draft', '비공개 상품', '', '', null, false),
      ('paused', 'paused', '일시중단 상품', '', '', now(), true)`;
    await sql`insert into product_features (id, product_id, name, emoji, summary, archived_at) values
      ('alice', 'prod', 'CSV 내보내기', '📊', '표 형식으로 내려받기', null),
      ('bob', 'prod', 'PDF 내보내기', '📄', '문서로 내려받기', null),
      ('carol', 'prod', '일괄 처리', '⚙️', '여러 항목을 한 번에', null),
      ('dave', 'prod', '자산 관리', '🗂', '파일을 모아 보기', null),
      ('eve', 'draft', '예약 발송', '🕒', '보낼 시각을 미리 정하기', null),
      ('frank', 'paused', '협업 보드', '🤝', '함께 편집하기', null),
      ('grace', 'prod', '보관된 기능', '🗄', '더 이상 쓰지 않음', now())`;
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await server?.stop();
    await sql?.end({ timeout: 5 });
  });

  async function run(query: string, variables: Record<string, unknown>, admin = false) {
    const result = await server.executeOperation(
      { query, variables },
      { contextValue: { getRoles: async () => (admin ? [AuthRole.Admin] : []) } }
    );
    if (result.body.kind !== 'single') throw new Error('Expected single GraphQL result');
    return result.body.singleResult;
  }

  const put = (featureId: string, input: Record<string, unknown>, admin = true) =>
    run(saveMutation, { featureId, input }, admin);
  const find = (featureId: string, admin = true) => run(findQuery, { featureId }, admin);
  async function version(featureId: string) {
    const result = await run(
      'query ($featureId:ID!){featureRelease(featureId:$featureId){version}}',
      { featureId },
      true
    );
    expect(result.errors).toBeUndefined();
    const record = result.data?.['featureRelease'] as { version: string };
    expect(record.version).toBeTruthy();
    return record.version;
  }
  const change = (featureId: string, expectedVersion: string, input: Record<string, unknown> | null) =>
    run(saveMutation, { featureId, expectedVersion, input }, true);
  async function page(after?: string) {
    const result = await run(recentQuery, { after });
    expect(result.errors).toBeUndefined();
    return result.data?.['recentFeatureReleases'] as {
      items: { featureId: string; releasedOn: string }[];
      nextCursor: string | null;
    };
  }

  it('비관리자는 공개 정식 출시만 보고 관리자 조회·저장은 차단된다', async () => {
    for (const result of [
      await find('alice', false),
      await put('alice', validInput, false),
      await run(saveMutation, { featureId: 'alice', input: null }, false),
    ])
      expect(result.errors).toHaveLength(1);

    expect(await put('alice', validInput)).toMatchObject({ data: { saveFeatureRelease: true } });
    expect(await page()).toEqual({ items: [aliceRelease], nextCursor: null });
    expect((await find('alice')).data).toEqual({ featureRelease: aliceRelease });
  });

  it('영어 목록에서 현재 원문과 일치하는 상품명과 기능명 번역만 사용한다', async () => {
    const store = new PostgresqlTranslationRepository(drizzle(sql));
    for (const [entityType, entityId, source, value] of [
      ['Product', 'prod', '달룬', 'Darun'],
      ['ProductFeature', 'alice', 'CSV 내보내기', 'CSV export'],
    ] as const) {
      await store.upsert({
        entityType,
        entityId,
        locale: 'en',
        field: 'name',
        value,
        sourceHash: computeSourceHash(source, 'name'),
        model: 'fixture',
        promptVersion: 'fixture',
      });
    }
    await put('alice', { ...validInput, summaryEn: 'Export as CSV.' });
    const query = `{recentFeatureReleases(locale:"en"){items {productName featureName summary}}}`;
    expect((await run(query, {})).data).toEqual({
      recentFeatureReleases: {
        items: [{ productName: 'Darun', featureName: 'CSV export', summary: 'Export as CSV.' }],
      },
    });
    expect((await page()).items).toEqual([aliceRelease]);
    await sql`update product_features set name='표 저장' where id='alice'`;
    await change('alice', await version('alice'), validInput);
    expect((await run(query, {})).data).toEqual({
      recentFeatureReleases: { items: [{ productName: 'Darun', featureName: '표 저장', summary: validInput.summary }] },
    });
  });
  it('확인한 정식 출시만 받고 날짜·요약·원문을 검증한다', async () => {
    for (const input of [
      { ...validInput, confirmed: false },
      { ...validInput, releasedOn: '0000-01-01' },
      { ...validInput, releasedOn: '2026-13-01' },
      { ...validInput, releasedOn: '2026-02-30' },
      { ...validInput, releasedOn: '20260105' },
      { ...validInput, releasedOn: '2999-12-31' },
      { ...validInput, summary: '   ' },
      { ...validInput, summary: '가'.repeat(301) },
      { ...validInput, summaryEn: 'a'.repeat(301) },
      { ...validInput, summary: '두 줄\n요약' },
      { ...validInput, sourceUrl: 'http://example.com/a' },
      { ...validInput, sourceUrl: 'javascript:alert(1)' },
      { ...validInput, sourceUrl: 'https://localhost/a' },
      { ...validInput, sourceUrl: 'https://user:pass@example.com/a' },
      { ...validInput, sourceUrl: `https://example.com/${'a'.repeat(2029)}` },
    ]) {
      expect((await put('alice', input)).errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
    }
    for (const featureId of ['missing', 'grace']) {
      expect((await put(featureId, validInput)).errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
    }
    expect((await find('alice')).data).toEqual({ featureRelease: null });

    expect(await put('alice', { ...validInput, summary: '가'.repeat(300) })).toMatchObject({
      data: { saveFeatureRelease: true },
    });
    expect(await put('bob', { ...validInput, sourceUrl: `https://example.com/${'a'.repeat(2028)}` })).toMatchObject({
      data: { saveFeatureRelease: true },
    });
  });

  it('정식 출시일은 한국 기준 오늘까지 허용한다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      // 2026-01-01 15:30 UTC = 2026-01-02 00:30 KST. 한국 기준 오늘이 2026-01-02이므로 이 날짜는 허용된다.
      vi.setSystemTime(new Date('2026-01-01T15:30:00Z'));
      expect(await put('alice', { ...validInput, releasedOn: '2026-01-02' })).toMatchObject({
        data: { saveFeatureRelease: true },
      });
      expect((await put('bob', { ...validInput, releasedOn: '2026-01-03' })).errors?.[0]?.extensions?.code).toBe(
        'BAD_USER_INPUT'
      );
    } finally {
      vi.useRealTimers();
    }
    expect((await find('bob')).data).toEqual({ featureRelease: null });
  });

  it('동시 등록과 오래된 정정·삭제가 최신 내용을 덮어쓰거나 되살리지 않는다', async () => {
    const results = await Promise.all([put('alice', validInput), put('alice', validInput)]);
    expect(new Set(results.map(result => result.data?.['saveFeatureRelease']))).toEqual(new Set([false, true]));
    const original = await version('alice');
    expect((await change('alice', original, { ...validInput, summary: '정정' })).data).toEqual({
      saveFeatureRelease: true,
    });
    expect((await change('alice', original, validInput)).data).toEqual({ saveFeatureRelease: false });
    expect((await change('alice', original, null)).data).toEqual({ saveFeatureRelease: false });
    expect((await find('alice')).data).toEqual({ featureRelease: { ...aliceRelease, summary: '정정' } });
    const revised = await version('alice');
    expect((await change('alice', revised, null)).data).toEqual({ saveFeatureRelease: true });
    expect((await change('alice', revised, validInput)).data).toEqual({ saveFeatureRelease: false });
    expect((await find('alice')).data).toEqual({ featureRelease: null });
    expect((await put('alice', validInput)).data).toEqual({ saveFeatureRelease: true });
    expect((await change('alice', original, null)).data).toEqual({ saveFeatureRelease: false });
  });

  it('같은 버전의 정정과 삭제가 겹치면 먼저 잠근 정정만 반영한다', async () => {
    await put('alice', validInput);
    const original = await version('alice');
    const waitForLocks = async (count: number) => {
      await vi.waitFor(
        async () => {
          const [row] =
            await sql`select count(*)::int as waiting from pg_stat_activity where datname=current_database() and wait_event_type='Lock'`;
          expect(row?.['waiting']).toBe(count);
        },
        { timeout: 3000 }
      );
    };
    const pending: Promise<{ data?: Record<string, unknown> | null }>[] = [];
    try {
      await sql.begin(async tx => {
        await tx`select feature_id from product_feature_releases where feature_id='alice' for update`;
        pending.push(change('alice', original, { ...validInput, summary: '먼저 정정' }));
        await waitForLocks(1);
        pending.push(change('alice', original, null));
        await waitForLocks(2);
      });
    } finally {
      await Promise.allSettled(pending);
    }
    const results = await Promise.all(pending);
    expect(results.map(result => result.data)).toEqual([{ saveFeatureRelease: true }, { saveFeatureRelease: false }]);
    expect((await page()).items).toEqual([{ ...aliceRelease, summary: '먼저 정정' }]);
  });
  it('중복 저장은 정정으로 반영되고 유일한 한 행만 남긴다', async () => {
    expect(await put('alice', validInput)).toMatchObject({ data: { saveFeatureRelease: true } });
    expect(
      await change('alice', await version('alice'), {
        releasedOn: '2026-03-01',
        summary: '정정된 요약',
        sourceUrl: 'https://example.com/corrected',
        confirmed: true,
      })
    ).toMatchObject({ data: { saveFeatureRelease: true } });

    expect((await find('alice')).data).toEqual({
      featureRelease: {
        ...aliceRelease,
        releasedOn: '2026-03-01',
        summary: '정정된 요약',
        sourceUrl: 'https://example.com/corrected',
      },
    });
    expect(await page()).toEqual({
      nextCursor: null,
      items: [
        {
          ...aliceRelease,
          releasedOn: '2026-03-01',
          summary: '정정된 요약',
          sourceUrl: 'https://example.com/corrected',
        },
      ],
    });
    expect(await sql`select feature_id from product_feature_releases`).toHaveLength(1);
    await expect(
      sql`insert into product_feature_releases (feature_id, released_on, summary, source_url)
        values ('alice', '2026-03-02', '중복', 'https://example.com/dup')`
    ).rejects.toThrow();
  });

  it('명시한 null만 정식 출시를 제거하고 누락된 요청은 지우지 않는다', async () => {
    expect(await put('alice', validInput)).toMatchObject({ data: { saveFeatureRelease: true } });

    for (const result of [
      await run(saveMutation, { featureId: 'alice' }, true),
      await run(saveWithoutInput, { featureId: 'alice' }, true),
    ]) {
      expect(result.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
    }
    expect((await find('alice')).data).toEqual({ featureRelease: aliceRelease });

    const current = await version('alice');
    expect(await change('alice', current, null)).toMatchObject({
      data: { saveFeatureRelease: true },
    });
    expect((await find('alice')).data).toEqual({ featureRelease: null });
    expect(await page()).toEqual({ items: [], nextCursor: null });
    expect(await change('alice', current, null)).toMatchObject({
      data: { saveFeatureRelease: false },
    });
  });

  it('비공개 상품·일시중단 상품·보관된 기능은 최신 목록에서 제외한다', async () => {
    for (const featureId of ['alice', 'eve', 'frank', 'carol']) {
      expect(await put(featureId, validInput)).toMatchObject({ data: { saveFeatureRelease: true } });
    }
    await sql`update product_features set archived_at = now() where id = 'carol'`;

    expect(await page()).toEqual({ items: [aliceRelease], nextCursor: null });
    for (const featureId of ['eve', 'frank', 'carol']) {
      expect(await find(featureId)).toMatchObject({ data: { featureRelease: { featureId } } });
    }
    expect(await change('carol', await version('carol'), null)).toMatchObject({
      data: { saveFeatureRelease: true },
    });
  });

  it('같은 날 출시된 기능이 50개를 넘어도 다음 페이지에서 빠짐없이 이어진다', async () => {
    for (const featureId of ['carol', 'alice', 'bob']) {
      expect(await put(featureId, { ...validInput, releasedOn: '2025-06-01' })).toMatchObject({
        data: { saveFeatureRelease: true },
      });
    }
    expect((await page()).items.map(({ featureId }) => featureId)).toEqual(['alice', 'bob', 'carol']);

    for (let k = 0; k < 55; k += 1) {
      const releasedOn = k === 0 ? '2025-04-01' : '2025-05-01';
      await sql`insert into product_features (id, product_id, name, emoji, summary)
        values (${`bulk-${k}`}, 'prod', ${`일괄 기능 ${k}`}, '📦', '일괄 요약')`;
      await sql`insert into product_feature_releases (feature_id, released_on, summary, source_url)
        values (${`bulk-${k}`}, ${releasedOn}, ${`일괄 요약 ${k}`}, ${`https://example.com/bulk/${k}`})`;
    }

    const first = await page();
    expect(first.items).toHaveLength(50);
    expect(first.nextCursor).toBeTruthy();
    const second = await page(first.nextCursor!);
    expect(second.nextCursor).toBeNull();
    expect(second.items).toHaveLength(8);
    const all = [...first.items, ...second.items];
    expect(all.slice(0, 3).map(row => row.featureId)).toEqual(['alice', 'bob', 'carol']);
    expect(all.at(-1)?.featureId).toBe('bulk-0');
    expect(new Set(all.map(row => row.featureId)).size).toBe(58);
    expect((await run(recentQuery, { after: 'invalid' })).errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
  });
});
