import 'reflect-metadata';
import type { Drizzle } from '@darun/provider-database';
import { inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { products } from '../entities/ProductSchema';
import { productScreenshots } from '../entities/ProductScreenshotsSchema';
import { PostgresqlProductRepository } from '../repositories/PostgresqlProductRepository';
import { PostgresqlProductScreenshotRepository } from '../repositories/PostgresqlProductScreenshotRepository';

const url = process.env.VISUAL_APP_SEARCH_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const fixtures = [
  { id: '526-a', name: '달력 도구', slug: 'calendar-tool' },
  { id: '526-b', name: 'Calendar Desktop', slug: 'calendar-desktop' },
  { id: '526-c', name: '일정 공유', slug: 'shared-calendar' },
  { id: '526-d', name: '미발행', slug: 'calendar-draft', publishedAt: null },
  { id: '526-e', name: '화면 없음', slug: 'calendar-no-screen', previousNames: ['옛날 캘린더'] },
  { id: '526-f', name: '특수문자', slug: 'literal%_\\tool' },
  { id: '526-g', name: '와일드카드 대조', slug: 'literalXYtool' },
  { id: '526-h', name: 'name%_\\literal', slug: 'name-literal' },
  { id: '526-i', name: 'nameXYliteral', slug: 'name-wildcard-control' },
  { id: '526-j', name: '바다플러스 스토어', slug: 'bada-store' },
  { id: '526-k', name: '바다 (Bada)', slug: 'ocean', previousNames: ['푸른 물결 (Blue Wave)'] },
  { id: '526-l', name: '바다 지도 (Bada Map)', slug: 'bada-map' },
  { id: '526-m', name: '바다지도', slug: 'sea-chart' },
  { id: '526-n', name: '노을 지도', slug: 'sunset-map' },
  { id: '526-o', name: '구름맵', slug: 'cloud-map' },
  { id: '526-p', name: '안개\u00a0도감', slug: 'fog-book', previousNames: ['이슬\u3000도감'] },
];
const ids = fixtures.map(row => row.id);

suite('Visual 앱 이름·slug 검색 (격리 PostgreSQL 필요)', () => {
  let sql: postgres.Sql;
  let db: Drizzle;
  let repo: PostgresqlProductRepository;

  beforeAll(async () => {
    const target = new URL(url!);
    if (
      !['localhost', '127.0.0.1'].includes(target.hostname) ||
      target.pathname !== '/darun_visual_app_search' ||
      !['postgres:', 'postgresql:'].includes(target.protocol) ||
      target.search ||
      target.hash
    ) {
      throw new Error('Requires isolated local darun_visual_app_search database');
    }
    sql = postgres(url!, { max: 1, connect_timeout: 5 });
    db = drizzle(sql);
    repo = new PostgresqlProductRepository(db);
    await migrate(db, {
      migrationsFolder: resolve(__dirname, '../../../../../apps/graphql-api/scripts/migrations'),
    });
    await db.transaction(async tx => {
      await tx.insert(products).values(
        fixtures.map(row => ({
          summary: '',
          logoUrl: '',
          publishedAt: new Date('2026-01-01T00:00:00Z'),
          ...row,
        }))
      );
      await tx
        .insert(productScreenshots)
        .values(
          fixtures
            .filter(row => row.id !== '526-e')
            .map(row => ({ id: `${row.id}-shot`, productId: row.id, imageUrl: 'fixture.png', imageAlt: row.name }))
        );
      // Multiple screenshots must not duplicate the app or inflate its count.
      await tx.insert(productScreenshots).values({
        id: '526-a-second-shot',
        productId: '526-a',
        imageUrl: 'second.png',
        imageAlt: '두 번째 화면',
      });
    });
  }, 30_000);

  afterAll(async () => {
    try {
      if (db) {
        await db.transaction(async tx => {
          await tx.delete(productScreenshots).where(inArray(productScreenshots.productId, ids));
          await tx.delete(products).where(inArray(products.id, ids));
        });
      }
    } finally {
      await sql?.end({ timeout: 5 });
    }
  });

  it.each(['달력 도구', 'calendar-tool', 'ENDAR-TO'])('%s로 이름이 다른 앱을 찾는다', async query => {
    const result = await repo.findVisualApps({ query, limit: 24 });
    expect(result.products.map(product => product.id)).toEqual(['526-a']);
    expect(result.total).toBe(1);
  });

  it.each([
    ['구름 맵', ['526-o']],
    ['구름맵', ['526-o']],
    ['노을지도', ['526-n']],
    ['노을 지도', ['526-n']],
    ['지도 노을', ['526-n']],
    ['화면없음', []],
    ['화면 없음', []],
    ['노을 맵', []],
    ['안개도감', ['526-p']],
  ])('띄어쓰기가 달라도 앱 탭과 화면 탭에서 같은 앱을 찾는다: %s', async (query, expected) => {
    const apps = await repo.findVisualApps({ query, limit: 24 });
    expect(apps.products.map(product => product.id)).toEqual(expected);
    expect(apps.total).toBe(expected.length);
    const filter = { query };
    const screenshots = new PostgresqlProductScreenshotRepository(db);
    const found = await screenshots.findManyVisualPublishedByFilterAndAfterIdAndLimit(filter, 24);
    expect(found.map(screenshot => screenshot.id)).toEqual(expected.map(id => `${id}-shot`));
    expect(await screenshots.countVisualPublishedByFilter(filter)).toBe(expected.length);
  });

  it.each(['%', '_', '\\', '%_\\'])('%s를 이름과 slug에서 리터럴로 검색한다', async query => {
    const result = await repo.findVisualApps({ query, limit: 24 });
    expect(result.products.map(product => product.id)).toEqual(['526-h', '526-f']);
    expect(result.total).toBe(2);
  });

  it('공개 서비스를 이름·slug·이전 이름으로 찾고 정확한 이름과 앞부분 일치를 먼저 둔다', async () => {
    const slugs = async (query: string, limit = 24) =>
      (await repo.findPublishedByName(query, limit)).map(product => product.slug);
    const matched = await slugs('calendar');
    // The order inside a rank follows the database collation.
    expect(matched.slice(0, 3).sort()).toEqual(['calendar-desktop', 'calendar-no-screen', 'calendar-tool']);
    expect(matched.slice(3)).toEqual(['shared-calendar']);
    expect(await slugs('일정 공유')).toEqual(['shared-calendar']);
    expect(await slugs('캘린더')).toEqual(['calendar-no-screen']);
    expect(await slugs('미발행')).toEqual([]);
    expect(await slugs('calendar', 1)).toHaveLength(1);
    expect(await slugs('%_\\')).toEqual(expect.arrayContaining(['literal%_\\tool', 'name-literal']));
    expect(await slugs('%_\\')).toHaveLength(2);
  });

  it.each(['바다', 'bada', 'BADA', 'ocean', 'Blue Wave'])(
    '「한글 (영문)」으로 등록한 이름의 한쪽만 입력해도 그 서비스를 맨 앞에 둔다: %s',
    async query => {
      const [first] = await repo.findPublishedByName(query, 24);
      expect(first?.slug).toBe('ocean');
    }
  );

  it.each([
    ['바다지도', ['sea-chart', 'bada-map']],
    ['바다 지도', ['bada-map', 'sea-chart']],
    ['ba da', ['ocean']],
    ['푸른물결', ['ocean']],
    ['달력도구', ['calendar-tool']],
    ['안개 도감', ['fog-book']],
    ['안개도감', ['fog-book']],
    ['이슬도감', ['fog-book']],
  ])('띄어쓰기가 달라도 찾고 똑같이 적은 이름을 먼저 둔다: %s', async (query, expected) => {
    const matched = await repo.findPublishedByName(query, 24);
    expect(matched.map(product => product.slug).slice(0, expected.length)).toEqual(expected);
  });

  it('공개·화면 존재 조건과 내림차순 페이지 경계를 목록·전체 건수에 유지한다', async () => {
    const first = await repo.findVisualApps({ query: 'calendar', limit: 2 });
    expect(first.products.map(product => product.id)).toEqual(['526-c', '526-b']);
    expect(first.total).toBe(3);
    const next = await repo.findVisualApps({ query: 'calendar', limit: 2, afterId: '526-b' });
    expect(next.products.map(product => product.id)).toEqual(['526-a']);
    expect(next.total).toBe(3);
  });

  it('정확한 상품 필터와 검색 조건을 함께 적용한다', async () => {
    const match = await repo.findVisualApps({ query: 'calendar', productSlug: 'calendar-tool', limit: 24 });
    expect(match.products.map(product => product.id)).toEqual(['526-a']);
    expect(match.total).toBe(1);
    expect(await repo.findVisualApps({ query: 'calendar', productSlug: 'name-literal', limit: 24 })).toEqual({
      products: [],
      total: 0,
    });
  });
});
