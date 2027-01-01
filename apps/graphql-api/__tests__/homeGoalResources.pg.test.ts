import 'reflect-metadata';
import type { ApolloServer } from '@apollo/server';
import { PostgresqlTranslationRepository } from '@darun/translation-datasource';
import { TranslationService, computeSourceHash } from '@darun/translation-domain';
import { createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import type { Sql } from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { PostgresqlHomeGoalResources } from '../src/adapters/PostgresqlHomeGoalResources';
import { HomeGoalResourcesResolver } from '../src/app/graphql/HomeGoalResources.resolver';
import { adminRequests, openTestDatabase } from './adminGraphql.fixture';

const url = process.env['HOME_GOAL_RESOURCES_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;
const adminFields = 'kind reference slug reasonKo reasonEn';
const readPublic = `query($goal: HomeDiscoveryGoal!, $locale: String!) {
  publicHomeGoalResources(goal: $goal, locale: $locale) { kind slug title reason }
}`;
const readAdmin = `query($goal: HomeDiscoveryGoal!) { adminHomeGoalResources(goal: $goal) { ${adminFields} } }`;
const saveResource = `mutation($input: HomeGoalResourceInput!) { saveHomeGoalResource(input: $input) { ${adminFields} } }`;
const removeResource = `mutation($goal: HomeDiscoveryGoal!, $kind: HomeDiscoveryResourceKind!, $reference: ID!) {
  removeHomeGoalResource(goal: $goal, kind: $kind, reference: $reference)
}`;
const goal = 'TEAM_WIKI';
const otherGoal = 'PROJECT_PLANNING';
const service = {
  kind: 'SERVICE',
  slug: 'wiki-tool',
  reasonKo: '권한별로 위키를 정리할 수 있어요.',
  reasonEn: 'Organize your wiki by access level.',
};
const magazine = {
  kind: 'MAGAZINE',
  slug: 'wiki-writing',
  reasonKo: '첫 문서의 목차를 고를 때 참고하세요.',
  reasonEn: 'Choose an outline for your first article.',
};
const guide = {
  kind: 'VISUAL_GUIDE',
  slug: 'wiki-screens',
  reasonKo: '문서 공유 설정이 어디에 있는지 살펴보세요.',
  reasonEn: 'See where to find document sharing controls.',
};

suite('목적별 자료의 GraphQL 편집과 공개 범위', () => {
  let sql: Sql;
  let server: ApolloServer;
  let translations: PostgresqlTranslationRepository;

  beforeAll(async () => {
    sql = openTestDatabase(url!, 'darun_home_goal_resources');
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    translations = new PostgresqlTranslationRepository(db);
    const resolver = new HomeGoalResourcesResolver(
      new PostgresqlHomeGoalResources(db),
      new TranslationService(translations)
    );
    server = createServer({
      options: {
        resolvers: [HomeGoalResourcesResolver],
        container: { get: () => resolver },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 30_000);

  beforeEach(async () => {
    await sql`delete from home_goal_resources`;
    await sql`delete from translations where entity_id = 'product-wiki'`;
    await sql`delete from visual_guides`;
    await sql`delete from product_screenshots`;
    await sql`delete from magazines`;
    await sql`delete from products`;
    await sql`insert into products (id, slug, name, summary, logo_url, published_at, visibility_paused) values
      ('product-wiki', 'wiki-tool', '팀 위키 도구', '', '', '2026-01-01', false),
      ('product-guide', 'guide-tool', '자료집 도구', '', '', '2026-01-01', false),
      ('product-hidden', 'hidden-tool', '숨긴 상품', '', '', '2026-01-01', true)`;
    await sql`insert into magazines (id, slug, title, background_image_url, author_id, published_at) values
      ('wiki-article', 'wiki-writing', '팀 위키를 시작하는 법', '', 'editor', '2026-01-01'),
      ('private-article', 'private-writing', '매거진 초안', '', 'editor', null)`;
    await sql`insert into visual_guides (slug, title, introduction, published) values
      ('wiki-screens', '문서 공유 화면 자료집', '문서 공유 UI를 모았습니다.', true),
      ('empty-guide', '비어 있는 자료집', '공개할 화면이 없습니다.', true)`;
    await sql`insert into product_screenshots (id, product_id, title, image_url, image_alt) values
      ('guide-shot', 'product-guide', '문서 공유', 'https://example.com/sharing.png', '문서 공유 메뉴')`;
    await sql`insert into visual_guide_items (guide_slug, screenshot_id, image_revision, position, reason) values
      ('wiki-screens', 'guide-shot', 1, 0, '공유 권한을 보여 줍니다.')`;
  });

  afterAll(async () => {
    await server?.stop();
    await sql?.end({ timeout: 5 });
  });

  const { execute, data } = adminRequests(() => server);

  const save = (resource: typeof service, selectedGoal = goal) =>
    data(saveResource, { input: { goal: selectedGoal, ...resource } }, true);
  const read = (selectedGoal = goal, locale = 'ko') => data(readPublic, { goal: selectedGoal, locale });

  it('목적과 언어에 맞는 세 유형의 공개 상세를 반환하고 중복 저장은 기존 항목을 갱신한다', async () => {
    expect(await read()).toEqual({ publicHomeGoalResources: [] });
    await save(service);
    await save(magazine);
    await save(guide);
    await save({ ...service, reasonKo: '부서별 문서 공간을 나눌 수 있어요.' });
    await save({ ...service, reasonEn: 'Plan together in one workspace.' }, otherGoal);

    expect(await read()).toEqual({
      publicHomeGoalResources: [
        { kind: 'SERVICE', slug: 'wiki-tool', title: '팀 위키 도구', reason: '부서별 문서 공간을 나눌 수 있어요.' },
        { kind: 'MAGAZINE', slug: 'wiki-writing', title: '팀 위키를 시작하는 법', reason: magazine.reasonKo },
        { kind: 'VISUAL_GUIDE', slug: 'wiki-screens', title: '문서 공유 화면 자료집', reason: guide.reasonKo },
      ],
    });
    expect(await read(otherGoal, 'en')).toEqual({
      publicHomeGoalResources: [
        { kind: 'SERVICE', slug: 'wiki-tool', title: '팀 위키 도구', reason: 'Plan together in one workspace.' },
      ],
    });

    expect(await data(removeResource, { goal, kind: 'SERVICE', reference: 'product-wiki' }, true)).toEqual({
      removeHomeGoalResource: true,
    });
    expect(await read()).toMatchObject({ publicHomeGoalResources: [{ kind: 'MAGAZINE' }, { kind: 'VISUAL_GUIDE' }] });
    expect(await read(otherGoal)).toMatchObject({ publicHomeGoalResources: [{ kind: 'SERVICE' }] });
  });

  it('영어 목록은 지금 이름의 번역이 있는 서비스를 영어 이름으로 보이고, 번역이 없거나 낡았으면 원래 이름으로 보인다', async () => {
    await save(service);
    await save({ ...service, slug: 'guide-tool' });
    await save(magazine);
    await translations.upsert({
      entityType: 'Product',
      entityId: 'product-wiki',
      locale: 'en',
      field: 'name',
      value: 'Team Wiki Tool',
      sourceHash: computeSourceHash('팀 위키 도구', 'name'),
      model: 'fixture',
      promptVersion: 'fixture',
    });
    const titles = (...[untranslated, wiki, article]: string[]) => ({
      publicHomeGoalResources: [
        { slug: 'guide-tool', title: untranslated },
        { slug: 'wiki-tool', title: wiki },
        { slug: 'wiki-writing', title: article },
      ],
    });
    expect(await read(goal, 'en')).toMatchObject(titles('자료집 도구', 'Team Wiki Tool', '팀 위키를 시작하는 법'));
    expect(await read()).toMatchObject(titles('자료집 도구', '팀 위키 도구', '팀 위키를 시작하는 법'));

    await sql`update products set name = '새 위키 도구' where id = 'product-wiki'`;
    expect(await read(goal, 'en')).toMatchObject(titles('자료집 도구', '새 위키 도구', '팀 위키를 시작하는 법'));
  });

  it('삭제·공개 중지·이미지 교체를 바로 반영하고 나머지 유형의 자료는 유지한다', async () => {
    await save(service);
    await save(magazine);
    await save(guide);
    await sql`update products set visibility_paused = true where id = 'product-wiki'`;
    await sql`update product_screenshots set image_revision = 2 where id = 'guide-shot'`;
    expect(await read(goal, 'en')).toEqual({
      publicHomeGoalResources: [
        { kind: 'MAGAZINE', slug: 'wiki-writing', title: '팀 위키를 시작하는 법', reason: magazine.reasonEn },
      ],
    });

    await sql`delete from magazines where id = 'wiki-article'`;
    await sql`insert into magazines (id, slug, title, background_image_url, author_id, published_at) values
      ('replacement-article', 'wiki-writing', '주소만 같은 다른 글', '', 'editor', '2026-01-01')`;
    await sql`delete from visual_guides where slug = 'wiki-screens'`;
    await sql`insert into visual_guides (slug, title, introduction, published) values
      ('wiki-screens', '주소만 같은 새 자료집', '다른 내용입니다.', true)`;
    await sql`insert into visual_guide_items (guide_slug, screenshot_id, image_revision, position, reason) values
      ('wiki-screens', 'guide-shot', 2, 0, '새 안내입니다.')`;
    expect(await read()).toEqual({ publicHomeGoalResources: [] });
    expect(await data(readAdmin, { goal }, true)).toMatchObject({
      adminHomeGoalResources: [{ reference: 'product-wiki', slug: 'wiki-tool' }],
    });

    await sql`update products set visibility_paused = false, slug = 'renamed-wiki' where id = 'product-wiki'`;
    expect(await read()).toMatchObject({ publicHomeGoalResources: [{ kind: 'SERVICE', slug: 'renamed-wiki' }] });
    expect(await data(readAdmin, { goal }, true)).toMatchObject({
      adminHomeGoalResources: [{ reference: 'product-wiki', slug: 'renamed-wiki' }],
    });
  });

  it('편집을 시작한 뒤 주소를 다른 상품이 가져가면 그 상품에 이유를 저장하지 않는다', async () => {
    await save(service);
    await sql`update products set slug = 'renamed-wiki' where id = 'product-wiki'`;
    await sql`update products set slug = 'wiki-tool' where id = 'product-guide'`;
    const result = await execute(saveResource, { input: { goal, ...service, reference: 'product-wiki' } }, true);
    expect(result.errors).toMatchObject([{ extensions: { code: 'BAD_USER_INPUT' } }]);
    expect(await read()).toMatchObject({ publicHomeGoalResources: [{ kind: 'SERVICE', slug: 'renamed-wiki' }] });
    await data(
      saveResource,
      {
        input: {
          goal,
          ...service,
          slug: 'renamed-wiki',
          reference: 'product-wiki',
          reasonEn: 'Keep the wiki current.',
        },
      },
      true
    );
    expect(await read(goal, 'en')).toMatchObject({
      publicHomeGoalResources: [{ slug: 'renamed-wiki', reason: 'Keep the wiki current.' }],
    });
  });

  it('홈에서 뺀 자료는 이전 편집본을 저장해도 돌아오지 않고, 새로 추가할 때만 다시 보인다', async () => {
    const edited = { ...service, reference: 'product-wiki', reasonKo: '이전에 연 화면에서 고친 이유' };
    await save(service);
    await save(service, otherGoal);
    await data(removeResource, { goal, kind: 'SERVICE', reference: 'product-wiki' }, true);

    const result = await execute(saveResource, { input: { goal, ...edited } }, true);
    expect(result.errors).toMatchObject([{ extensions: { code: 'CONFLICT' } }]);
    expect(await read()).toEqual({ publicHomeGoalResources: [] });
    expect(await data(readAdmin, { goal }, true)).toEqual({ adminHomeGoalResources: [] });
    expect(await read(otherGoal)).toMatchObject({ publicHomeGoalResources: [{ reason: service.reasonKo }] });

    await save({ ...service, reasonKo: edited.reasonKo });
    expect(await read()).toMatchObject({ publicHomeGoalResources: [{ reason: edited.reasonKo }] });
    await data(saveResource, { input: { goal, ...edited, reasonKo: '등록된 자료에서 고친 이유' } }, true);
    expect(await read()).toMatchObject({ publicHomeGoalResources: [{ reason: '등록된 자료에서 고친 이유' }] });
    expect(await read(otherGoal)).toMatchObject({ publicHomeGoalResources: [{ reason: service.reasonKo }] });
  });

  it('비관리자 편집과 비공개 자료·잘못된 이유를 거절한다', async () => {
    const unauthorized = { extensions: { code: 'UNAUTHORIZED' } };
    expect((await execute(readAdmin, { goal })).errors).toMatchObject([unauthorized]);
    expect((await execute(saveResource, { input: { goal, ...service } })).errors).toMatchObject([unauthorized]);
    expect((await execute(removeResource, { goal, kind: 'SERVICE', reference: 'product-wiki' })).errors).toMatchObject([
      unauthorized,
    ]);
    const badInput = { extensions: { code: 'BAD_USER_INPUT' } };
    for (const resource of [
      { ...service, slug: 'hidden-tool' },
      { ...magazine, slug: 'private-writing' },
      { ...guide, slug: 'empty-guide' },
      { ...service, reasonEn: ' ' },
      { ...service, reasonKo: '첫 줄\n두 번째 줄' },
      { ...service, reasonEn: 'x'.repeat(201) },
    ]) {
      expect((await execute(saveResource, { input: { goal, ...resource } }, true)).errors).toMatchObject([badInput]);
    }
    expect(await read()).toEqual({ publicHomeGoalResources: [] });
  });
});
