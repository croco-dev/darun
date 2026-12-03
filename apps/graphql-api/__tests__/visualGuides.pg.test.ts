import 'reflect-metadata';
import { PostgresqlProductScreenshotRepository, PostgresqlVisualGuides } from '@darun/products-datasource';
import { GetVisualScreenshots } from '@darun/products-domain';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
      published revision title
      items { screenshotId imageRevision reason screenshot { id imageRevision imageUrl } }
    }
  }
`;
const saveGuide = `
  mutation($draft: VisualGuideDraftInput!, $publish: Boolean!) {
    saveVisualGuide(draft: $draft, publish: $publish)
  }
`;

suite('공개 화면 자료집의 GraphQL 및 PostgreSQL 계약', () => {
  let sql: ReturnType<typeof postgres>;
  let server: ReturnType<typeof createServer>;

  beforeAll(async () => {
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_visual_guides') {
      throw new Error('Requires isolated local darun_visual_guides database');
    }
    sql = postgres(url!, { connect_timeout: 5, max: 5 });
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    const resolver = new VisualGuidesResolver(
      new PostgresqlVisualGuides(db),
      new GetVisualScreenshots(new PostgresqlProductScreenshotRepository(db))
    );
    server = createServer({
      options: {
        resolvers: [VisualGuidesResolver],
        container: { get: () => resolver },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 30_000);

  beforeEach(async () => {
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
    await server?.stop();
    await sql?.end({ timeout: 5 });
  });

  async function run(
    query: string,
    variables: Record<string, unknown>,
    role: 'admin' | 'user' | 'anonymous' = 'anonymous'
  ) {
    const result = await server.executeOperation(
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
});
