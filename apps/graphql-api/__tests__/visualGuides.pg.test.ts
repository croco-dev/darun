import 'reflect-metadata';
import {
  PostgresqlProductFlowRepository,
  PostgresqlProductScreenshotRepository,
  PostgresqlVisualGuides,
} from '@darun/products-datasource';
import { GetVisualScreenshotById, GetVisualScreenshotFlows, GetVisualScreenshots } from '@darun/products-domain';
import { VisualScreenshotQueryResolver } from '@darun/products-feature/server';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';
import { VisualGuidesResolver } from '../src/app/graphql/VisualGuides.resolver';

const url = process.env['VISUAL_GUIDES_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;
const firstId = '01KDBW88QYQCZ3V2MR9P2901T1';
const secondId = '01KDBW88QYQCZ3V2MR9P2901T2';
const hiddenId = '01KDBW88QYQCZ3V2MR9P2901T3';
const first = { screenshotId: firstId, imageRevision: 1, reason: '카드 등록 없이 가입할 수 있습니다.' };
const second = { screenshotId: secondId, imageRevision: 1, reason: '가입 전 필요한 항목을 안내합니다.' };
const draft = {
  slug: 'signup',
  title: '가입 화면',
  introduction: '서비스 두 곳의 가입 흐름을 살펴봅니다.',
  expectedRevision: 0,
  items: [second, first],
};

const readPublic = `
  query($slug: String!) {
    visualGuide(slug: $slug) {
      title
      items { reason screenshot { id title imageAlt imageUrl productName } }
    }
    visualGuides { nodes { slug } next }
  }
`;
const readAdmin = `
  query($slug: String!) {
    adminVisualGuide(slug: $slug) {
      slug published revision title introduction
      items { screenshotId imageRevision reason screenshot { id imageRevision imageUrl } }
    }
  }
`;
const saveGuide = `
  mutation($draft: VisualGuideDraftInput!, $publish: Boolean!) {
    saveVisualGuide(draft: $draft, publish: $publish)
  }
`;
const unpublishGuide = `
  mutation($slug: String!, $expectedRevision: Int!) {
    unpublishVisualGuide(slug: $slug, expectedRevision: $expectedRevision)
  }
`;
const searchScreenshots = `
  query($query: String!, $after: String) {
    adminVisualGuideScreenshots(query: $query, after: $after) { nodes { id } next }
  }
`;

suite('공개 화면 자료집의 GraphQL 및 PostgreSQL 계약', () => {
  let sql: ReturnType<typeof postgres>;
  let server: ReturnType<typeof createServer>;
  let screenshotCounts = 0;
  let failScreenshotCount = false;

  beforeAll(async () => {
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_visual_guides') {
      throw new Error('Requires isolated local darun_visual_guides database');
    }
    vi.stubEnv('CURSOR_SIGNATURE_SECRET', 'visual-guide-fixture-secret');
    sql = postgres(url!, { connect_timeout: 5, max: 5 });
    await migrate(drizzle(sql), { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    const db = drizzle(sql, {
      logger: {
        logQuery(query) {
          if (/^select count\(/i.test(query) && query.includes('from "product_screenshots"')) {
            screenshotCounts++;
            if (failScreenshotCount) throw new Error('화면 집계 실패');
          }
        },
      },
    });
    const screenshotRepository = new PostgresqlProductScreenshotRepository(db);
    const screenshots = new GetVisualScreenshots(screenshotRepository);
    const guides = new VisualGuidesResolver(new PostgresqlVisualGuides(db), screenshots);
    const publicScreenshots = new VisualScreenshotQueryResolver(
      screenshots,
      new GetVisualScreenshotById(screenshotRepository),
      new GetVisualScreenshotFlows(new PostgresqlProductFlowRepository(db))
    );
    server = createServer({
      options: {
        resolvers: [VisualGuidesResolver, VisualScreenshotQueryResolver],
        container: { get: target => (target === VisualGuidesResolver ? guides : publicScreenshots) },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 30_000);

  beforeEach(async () => {
    screenshotCounts = 0;
    failScreenshotCount = false;
    await sql`delete from visual_guides`;
    await sql`delete from product_screenshots`;
    await sql`delete from products`;
    await sql`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused)
      values
        ('product-a', 'product-a', '서비스 A', '', '', '2026-01-01', false),
        ('product-b', 'product-b', '서비스 B', '', '', '2026-01-01', false),
        ('product-c', 'product-c', '서비스 C', '', '', '2026-01-01', true)`;
    await sql`insert into product_screenshots (id, product_id, title, image_url, image_alt)
      values
        (${firstId}, 'product-a', '가입 A', 'https://example.com/a.png', '가입 입력란 A'),
        (${secondId}, 'product-b', '가입 B', 'https://example.com/b.png', '가입 입력란 B'),
        (${hiddenId}, 'product-c', '공개 중지 화면', 'https://example.com/private.png', '공개 중지 화면')`;
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await server?.stop();
    await sql?.end({ timeout: 5 });
  });

  async function run<Data extends Record<string, unknown> = Record<string, unknown>>(
    query: string,
    variables: Record<string, unknown>,
    role: 'admin' | 'user' | 'anonymous' = 'anonymous'
  ) {
    const result = await server.executeOperation<Data>(
      { query, variables },
      {
        contextValue: {
          getRoles: async () => (role === 'admin' ? [AuthRole.Admin] : []),
          getUserIdOrThrow: async () => {
            if (role !== 'anonymous') return 'guide-fixture-editor';
            throw new Error('Anonymous');
          },
        },
      }
    );
    if (result.body.kind !== 'single') throw new Error('Expected single result');
    return result.body.singleResult;
  }

  async function save(input: typeof draft, publish: boolean, role: 'admin' | 'user' | 'anonymous' = 'admin') {
    return run(saveGuide, { draft: input, publish }, role);
  }

  it('초안을 숨기고 관리자 발행 후에만 익명 목록과 상세에서 두 서비스의 순서와 선정 이유를 제공한다', async () => {
    const variables = { slug: draft.slug };
    expect(await save(draft, true, 'user')).toMatchObject({ errors: expect.any(Array) });
    expect(await save(draft, false)).toMatchObject({ data: { saveVisualGuide: 1 } });
    expect(await run(readAdmin, variables, 'user')).toMatchObject({ errors: expect.any(Array) });
    const adminList = '{ adminVisualGuides { nodes { slug title introduction published } } }';
    expect(await run(adminList, {}, 'user')).toMatchObject({ errors: expect.any(Array) });
    expect(await run(adminList, {}, 'admin')).toMatchObject({
      data: {
        adminVisualGuides: {
          nodes: [{ slug: draft.slug, title: draft.title, introduction: draft.introduction, published: false }],
        },
      },
    });
    expect(await run(readPublic, variables)).toMatchObject({
      data: { visualGuide: null, visualGuides: { nodes: [], next: null } },
    });
    expect(await save({ ...draft, expectedRevision: 1 }, true)).toMatchObject({ data: { saveVisualGuide: 2 } });
    expect(await run(readPublic, variables)).toMatchObject({
      data: {
        visualGuides: { nodes: [{ slug: draft.slug }], next: null },
        visualGuide: {
          title: draft.title,
          items: [
            { reason: second.reason, screenshot: { id: secondId, productName: '서비스 B' } },
            { reason: first.reason, screenshot: { id: firstId, productName: '서비스 A' } },
          ],
        },
      },
    });
  });

  it('관리자만 공개를 중지하고 저장된 내용을 같은 주소에서 다시 발행할 수 있다', async () => {
    const variables = { slug: draft.slug };
    const hidden = { data: { visualGuide: null, visualGuides: { nodes: [], next: null } } };
    expect(await save(draft, true)).toMatchObject({ data: { saveVisualGuide: 1 } });
    for (const role of ['anonymous', 'user'] as const) {
      expect(await run(unpublishGuide, { ...variables, expectedRevision: 1 }, role)).toMatchObject({
        errors: [expect.objectContaining({ extensions: { code: 'UNAUTHORIZED' } })],
      });
    }
    expect(await run(readPublic, variables)).toMatchObject({
      data: { visualGuide: { title: draft.title }, visualGuides: { nodes: [variables] } },
    });
    expect(await run(unpublishGuide, { ...variables, expectedRevision: 1 }, 'admin')).toEqual({
      data: { unpublishVisualGuide: 2 },
    });
    expect(await run(readPublic, variables)).toMatchObject(hidden);
    expect(await run(readAdmin, variables, 'admin')).toMatchObject({
      data: {
        adminVisualGuide: {
          ...variables,
          title: draft.title,
          introduction: draft.introduction,
          published: false,
          revision: 2,
          items: [second, first],
        },
      },
    });
    expect(await save({ ...draft, expectedRevision: 2 }, false)).toMatchObject({ data: { saveVisualGuide: 3 } });
    expect(await run(readPublic, variables)).toMatchObject(hidden);
    expect(await save({ ...draft, expectedRevision: 3 }, true)).toMatchObject({ data: { saveVisualGuide: 4 } });
    expect(await run(readPublic, variables)).toMatchObject({
      data: {
        visualGuide: {
          title: draft.title,
          items: [
            { reason: second.reason, screenshot: { id: secondId } },
            { reason: first.reason, screenshot: { id: firstId } },
          ],
        },
        visualGuides: { nodes: [variables] },
      },
    });
  });

  it('오래된 편집과 공개할 수 있는 화면이 없는 재발행은 상태를 바꾸지 않는다', async () => {
    const variables = { slug: draft.slug };
    const conflict = { errors: [expect.objectContaining({ extensions: { code: 'CONFLICT' } })] };
    const confirmed = { ...second, imageRevision: 2 };
    await sql`update product_screenshots set image_revision = 2 where id = ${secondId}`;
    const selected = { ...draft, items: [confirmed, first] };
    expect(await save(selected, true)).toMatchObject({ data: { saveVisualGuide: 1 } });
    const edited = { ...selected, expectedRevision: 1, title: '다른 편집자가 저장한 제목' };
    expect(await save(edited, false)).toMatchObject({ data: { saveVisualGuide: 2 } });
    expect(await run(unpublishGuide, { ...variables, expectedRevision: 1 }, 'admin')).toMatchObject(conflict);
    expect(await run(readPublic, variables)).toMatchObject({ data: { visualGuide: { title: edited.title } } });

    await sql`update product_screenshots set image_revision = 3 where id in (${firstId}, ${secondId})`;
    expect(await run(unpublishGuide, { ...variables, expectedRevision: 2 }, 'admin')).toMatchObject({
      data: { unpublishVisualGuide: 3 },
    });
    expect(await run(unpublishGuide, { ...variables, expectedRevision: 3 }, 'admin')).toMatchObject(conflict);
    expect(await save({ ...edited, expectedRevision: 2 }, true)).toMatchObject(conflict);
    expect(await save({ ...edited, expectedRevision: 3 }, true)).toMatchObject({
      errors: [expect.objectContaining({ extensions: { code: 'BAD_USER_INPUT' } })],
    });
    expect(await run(readAdmin, variables, 'admin')).toMatchObject({
      data: { adminVisualGuide: { title: edited.title, published: false, revision: 3, items: [confirmed, first] } },
    });

    await sql`update product_screenshots set image_revision = 2 where id = ${secondId}`;
    expect(await save({ ...edited, expectedRevision: 3 }, true)).toMatchObject({ data: { saveVisualGuide: 4 } });
    expect(await run(readPublic, variables)).toMatchObject({
      data: {
        visualGuide: { items: [{ reason: confirmed.reason, screenshot: { id: secondId } }] },
        visualGuides: { nodes: [variables] },
      },
    });
    expect(await run(readAdmin, variables, 'admin')).toMatchObject({
      data: { adminVisualGuide: { published: true, revision: 4, items: [confirmed, first] } },
    });
  });

  it('공개 메타데이터를 새로 읽고 이미지 교체와 공개 중지 및 삭제를 상세와 목록에 모두 반영한다', async () => {
    const variables = { slug: draft.slug };
    expect(await save(draft, true)).toMatchObject({ data: { saveVisualGuide: 1 } });
    await sql`update products set name = '서비스 A 개정' where id = 'product-a'`;
    await sql`update product_screenshots set title = '새 제목' where id = ${firstId}`;
    await sql`update product_screenshots set image_revision = 2, image_url = 'https://example.com/replacement.png' where id = ${secondId}`;
    expect(await run(readPublic, variables)).toMatchObject({
      data: {
        visualGuides: { nodes: [{ slug: draft.slug }] },
        visualGuide: {
          items: [{ reason: first.reason, screenshot: { title: '새 제목', productName: '서비스 A 개정' } }],
        },
      },
    });
    await sql`update products set visibility_paused = true where id = 'product-a'`;
    expect(await run(readPublic, variables)).toMatchObject({
      data: { visualGuide: null, visualGuides: { nodes: [] } },
    });
    expect(await run(readAdmin, variables, 'admin')).toMatchObject({
      data: {
        adminVisualGuide: {
          items: [
            { ...second, screenshot: { imageRevision: 2 } },
            { ...first, screenshot: null },
          ],
        },
      },
    });
    expect(
      await save({ ...draft, expectedRevision: 1, items: [{ ...second, imageRevision: 2 }, first] }, false)
    ).toMatchObject({
      data: { saveVisualGuide: 2 },
    });
    expect(await run(readPublic, variables)).toMatchObject({
      data: {
        visualGuide: {
          items: [{ reason: second.reason, screenshot: { imageUrl: 'https://example.com/replacement.png' } }],
        },
      },
    });
    await sql`delete from product_screenshots where id = ${secondId}`;
    expect(await run(readPublic, variables)).toMatchObject({
      data: { visualGuide: null, visualGuides: { nodes: [] } },
    });
    expect(await run(readAdmin, variables, 'admin')).toMatchObject({
      data: {
        adminVisualGuide: {
          items: [
            { ...second, imageRevision: 2, screenshot: null },
            { ...first, screenshot: null },
          ],
        },
      },
    });
  });

  it('유효하지 않은 변경을 거부하고 경쟁 저장과 항목 저장 실패 시 자료집을 원자적으로 보존한다', async () => {
    expect(await save({ ...draft, items: [] }, true)).toMatchObject({ errors: expect.any(Array) });
    expect(await save(draft, false)).toMatchObject({ data: { saveVisualGuide: 1 } });
    const stored = { ...draft, expectedRevision: 1 };
    for (const items of [
      [first, first],
      [{ ...first, screenshotId: hiddenId }],
      [{ ...first, screenshotId: 'missing' }],
    ]) {
      expect(await save({ ...stored, title: '저장되면 안 되는 제목', items }, true)).toMatchObject({
        errors: expect.any(Array),
      });
    }

    await sql`alter table visual_guide_items add constraint visual_guides_fixture_refusal check (reason <> '항목 저장 실패')`;
    try {
      expect(
        await save({ ...stored, title: '같이 롤백되는 제목', items: [{ ...first, reason: '항목 저장 실패' }] }, true)
      ).toMatchObject({
        errors: expect.any(Array),
      });
    } finally {
      await sql`alter table visual_guide_items drop constraint visual_guides_fixture_refusal`;
    }

    expect(await run(readAdmin, { slug: draft.slug }, 'admin')).toMatchObject({
      data: { adminVisualGuide: { title: draft.title, revision: 1, published: false, items: [second, first] } },
    });
    const results = await Promise.all([
      save({ ...stored, title: '첫 번째 편집', items: [first] }, false),
      save({ ...stored, title: '두 번째 편집', items: [second] }, false),
    ]);
    expect(results.filter(result => result.data?.['saveVisualGuide'] === 2)).toHaveLength(1);
    expect(results.filter(result => result.errors?.[0]?.extensions?.['code'] === 'CONFLICT')).toHaveLength(1);
    const winningIndex = results.findIndex(result => result.data?.['saveVisualGuide'] === 2);
    expect(await run(readAdmin, { slug: draft.slug }, 'admin')).toMatchObject({
      data: {
        adminVisualGuide: {
          revision: 2,
          title: winningIndex === 0 ? '첫 번째 편집' : '두 번째 편집',
          items: [winningIndex === 0 ? first : second],
        },
      },
    });
  });

  it('관리자 화면 검색은 현재 공개된 화면과 선택 시점 이미지 버전만 반환한다', async () => {
    const search = `
      query($query: String!) { adminVisualGuideScreenshots(query: $query) { nodes { id imageRevision } } }
    `;
    await sql`update product_screenshots set image_revision = 3 where id = ${firstId}`;
    expect(await run(search, { query: '서비스' })).toMatchObject({ errors: expect.any(Array) });
    expect(await run(search, { query: '서비스' }, 'admin')).toMatchObject({
      data: {
        adminVisualGuideScreenshots: {
          nodes: [
            { id: secondId, imageRevision: 1 },
            { id: firstId, imageRevision: 3 },
          ],
        },
      },
    });
    expect(await run(search, { query: ` ${'가'.repeat(100)} ` }, 'admin')).toMatchObject({
      data: { adminVisualGuideScreenshots: { nodes: [] } },
    });
    expect(await run(search, { query: '가'.repeat(101) }, 'admin')).toMatchObject({
      errors: [{ message: '화면 검색어는 100자 이하로 입력해 주세요.', extensions: { code: 'BAD_USER_INPUT' } }],
    });
  });

  it('검색과 더보기는 집계 없이 0건, 12건, 13건에서 목록과 다음 커서를 반환한다', async () => {
    const query = '페이지 경계';
    const id = (index: number) => String(index).padStart(26, '0');
    const readPage = async (after?: string) => {
      const result = await run<{ adminVisualGuideScreenshots: { nodes: { id: string }[]; next: string | null } }>(
        searchScreenshots,
        { query, after },
        'admin'
      );
      expect(result.errors).toBeUndefined();
      expect(screenshotCounts).toBe(0);
      return result.data!.adminVisualGuideScreenshots;
    };

    expect(await readPage()).toEqual({ nodes: [], next: null });

    await sql`insert into product_screenshots (id, product_id, image_url, image_alt, title)
      select lpad(n::text, 26, '0'), 'product-a', 'https://example.com/page.png', '', ${query}
      from generate_series(1, 12) as n`;
    const firstTwelve = Array.from({ length: 12 }, (_, index) => ({ id: id(12 - index) }));
    expect(await readPage()).toEqual({ nodes: firstTwelve, next: null });

    await sql`insert into product_screenshots (id, product_id, image_url, image_alt, title)
      values (${id(0)}, 'product-a', 'https://example.com/page.png', '', ${query})`;
    const firstPage = await readPage();
    expect(firstPage).toEqual({ nodes: firstTwelve, next: expect.any(String) });
    expect(await readPage(firstPage.next!)).toEqual({ nodes: [{ id: id(0) }], next: null });
  });

  it('집계가 실패해도 선택기는 공개 화면을 반환하고 공개 탐색의 총건수 조회는 오류를 반환한다', async () => {
    const query = '서비스';
    const total = 'query($query: String!) { visualScreenshots(query: $query) { totalCount } }';
    expect(await run(total, { query })).toMatchObject({ data: { visualScreenshots: { totalCount: 2 } } });
    expect(screenshotCounts).toBe(1);

    screenshotCounts = 0;
    failScreenshotCount = true;
    const picker = await run(searchScreenshots, { query }, 'admin');
    expect(picker.errors).toBeUndefined();
    expect(picker.data).toEqual({
      adminVisualGuideScreenshots: { nodes: [{ id: secondId }, { id: firstId }], next: null },
    });
    expect(screenshotCounts).toBe(0);

    expect((await run(total, { query })).errors).toMatchObject([
      { path: ['visualScreenshots'], extensions: { code: 'INTERNAL_SERVER_ERROR' } },
    ]);
    expect(screenshotCounts).toBe(1);
  });

  it('화면 30개를 순서대로 저장하고 공개하며, 페이지는 공개 가능한 자료집만 순회한다', async () => {
    const available = Array.from({ length: 31 }, (_, index) => ({ ...first, screenshotId: `screen-${index + 1}` }));
    const items = available.slice(0, 30);
    await sql`insert into product_screenshots (id, product_id, image_url, image_alt)
      select 'screen-' || n, 'product-a', 'https://example.com/sample.png', '샘플 화면'
      from generate_series(1, 31) as n`;
    expect(await save({ ...draft, items }, true)).toMatchObject({ data: { saveVisualGuide: 1 } });
    expect(await save({ ...draft, expectedRevision: 1, title: '보존 검증', items: available }, true)).toMatchObject({
      errors: [{ message: '화면은 최대 30개까지 저장할 수 있습니다.', extensions: { code: 'BAD_USER_INPUT' } }],
    });
    expect(await run(readPublic, { slug: draft.slug })).toMatchObject({
      data: {
        visualGuide: { title: draft.title, items: items.map(item => ({ screenshot: { id: item.screenshotId } })) },
      },
    });
    await sql`insert into visual_guides (slug, title, introduction, published)
      select 'guide-' || lpad(n::text, 2, '0'), '샘플 자료집', '샘플 소개', true
      from generate_series(1, 25) as n`;
    await sql`insert into visual_guide_items (guide_slug, screenshot_id, image_revision, position, reason)
      select slug, ${firstId}, 1, 0, '샘플 선정 이유'
      from visual_guides where slug like 'guide-%' and slug <> 'guide-01'`;
    const page = 'query($after: String) { visualGuides(after: $after) { nodes { slug } next } }';
    expect(await run(page, {})).toMatchObject({
      data: {
        visualGuides: {
          nodes: Array.from({ length: 24 }, (_, index) => ({ slug: `guide-${String(index + 2).padStart(2, '0')}` })),
          next: 'guide-25',
        },
      },
    });
    expect(await run(page, { after: 'guide-25' })).toMatchObject({
      data: { visualGuides: { nodes: [{ slug: draft.slug }], next: null } },
    });
    expect(await run(page, { after: 'invalid cursor' })).toMatchObject({
      errors: [{ extensions: { code: 'BAD_USER_INPUT' } }],
    });
  });
  it('관리자 목록은 제목·주소 검색과 공개 필터를 적용하고, 저장한 자료집을 최근 수정순 맨 앞에 둔다', async () => {
    const summaries = `
      query($query: String, $published: Boolean, $sort: AdminListSort, $first: Int, $after: String) {
        list: adminVisualGuideSummaries(query: $query, published: $published, sort: $sort, first: $first, after: $after) {
          totalCount
          edges { node { slug published revision createdAt updatedAt } }
          pageInfo { hasNextPage hasPreviousPage endCursor }
        }
      }
    `;
    type List = {
      list: {
        totalCount: number;
        edges: { node: { slug: string; published: boolean; revision: number } }[];
        pageInfo: { hasNextPage: boolean; hasPreviousPage: boolean; endCursor: string | null };
      };
    };
    await sql`insert into visual_guides (slug, title, introduction, published, revision, created_at, updated_at)
      values
        ('signup-a', '가입 화면', '소개', true, 1, '2026-01-01 00:00:00.000001', '2026-01-05'),
        ('signup-b', '가입 화면 모음', '소개', false, 1, '2026-01-01 00:00:00.000002', '2026-01-02'),
        ('checkout', '결제 100%', '소개', true, 1, '2026-01-03', '2026-01-03')`;
    const slugs = (result: { data?: List | null }) => result.data!.list.edges.map(edge => edge.node.slug);

    expect(await run(summaries, {}, 'user')).toMatchObject({ errors: expect.any(Array) });
    expect(slugs(await run<List>(summaries, {}, 'admin'))).toEqual(['checkout', 'signup-b', 'signup-a']);
    expect(slugs(await run<List>(summaries, { sort: 'RECENTLY_UPDATED' }, 'admin'))).toEqual([
      'signup-a',
      'checkout',
      'signup-b',
    ]);
    expect(slugs(await run<List>(summaries, { query: 'signup' }, 'admin'))).toEqual(['signup-b', 'signup-a']);
    expect(slugs(await run<List>(summaries, { query: '100%' }, 'admin'))).toEqual(['checkout']);
    expect(slugs(await run<List>(summaries, { published: false }, 'admin'))).toEqual(['signup-b']);

    const first = await run<List>(summaries, { query: '가입', first: 1 }, 'admin');
    expect(first.data!.list).toMatchObject({
      totalCount: 2,
      pageInfo: { hasNextPage: true, hasPreviousPage: false },
    });
    const next = await run<List>(
      summaries,
      { query: '가입', first: 1, after: first.data!.list.pageInfo.endCursor },
      'admin'
    );
    expect(slugs(next)).toEqual(['signup-a']);
    expect(next.data!.list.pageInfo.hasNextPage).toBe(false);
    expect(await run(summaries, { first: 1, after: first.data!.list.pageInfo.endCursor }, 'admin')).toMatchObject({
      errors: [{ extensions: { code: 'pagination/invalid-cursor' } }],
    });

    expect(await run(unpublishGuide, { slug: 'checkout', expectedRevision: 1 }, 'admin')).toMatchObject({
      data: { unpublishVisualGuide: 2 },
    });
    expect(slugs(await run<List>(summaries, { sort: 'RECENTLY_UPDATED' }, 'admin'))[0]).toBe('checkout');
  });
});
