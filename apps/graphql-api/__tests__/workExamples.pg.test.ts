import 'reflect-metadata';
import type { ApolloServer } from '@apollo/server';
import { DrizzleToken } from '@darun/provider-database';
import { AuthRole, createAuthChecker, createServer } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres, { type Sql } from 'postgres';
import { Container } from 'typedi';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { WorkExamplesResolver } from '../src/app/graphql/WorkExamples.resolver';

const url = process.env['WORK_EXAMPLES_TEST_DATABASE_URL'];
const suite = url ? describe : describe.skip;
const adminFields = 'id kind titleKo titleEn descriptionKo descriptionEn exampleUrl templateUrl published';
const readAdmin = `query($productId: ID!) { adminWorkExamples(productId: $productId) { ${adminFields} } }`;
const readPublic = `
  query($kind: WorkExampleKind!) {
    publicWorkExamples(kind: $kind) {
      id titleKo titleEn descriptionKo descriptionEn exampleUrl templateUrl productSlug productName
    }
  }
`;
const saveExample = `
  mutation($input: WorkExampleInput!) { saveWorkExample(input: $input) { ${adminFields} } }
`;
const alpha = 'work-example-alpha';
const beta = 'work-example-beta';
const unpublished = 'work-example-unpublished';
const roadmap = {
  productId: alpha,
  kind: 'ROADMAP',
  titleKo: '분기별 로드맵',
  titleEn: 'Quarterly roadmap',
  descriptionKo: '분기별 목표와 진행 상황을 정리한 예시입니다.',
  descriptionEn: 'An example of tracking quarterly goals and progress.',
  exampleUrl: 'https://example.com/roadmap',
  published: false,
};
const templateUrl = 'https://example.com/templates/roadmap';
const unauthorized = { extensions: { code: 'UNAUTHORIZED' } };
type Role = 'admin' | 'user' | 'anonymous';
type AdminExample = Omit<typeof roadmap, 'productId'> & { id: string; templateUrl: string | null };

suite('업무 예시의 공개 범위와 관리자 편집', () => {
  const containerId = 'work-examples-postgres-fixture';
  let sql: Sql;
  let server: ApolloServer;

  beforeAll(async () => {
    const target = new URL(url!);
    if (
      !['postgres:', 'postgresql:'].includes(target.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) ||
      target.pathname !== '/darun_work_examples' ||
      target.search ||
      target.hash
    ) {
      throw new Error('WORK_EXAMPLES_TEST_DATABASE_URL에는 격리된 로컬 darun_work_examples DB를 지정해 주세요.');
    }
    sql = postgres(target.href, { connect_timeout: 5, max: 2 });
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    const container = Container.of(containerId);
    container.set(DrizzleToken, db);
    server = createServer({
      options: {
        resolvers: [WorkExamplesResolver],
        container: { get: type => container.get(type) },
        authChecker: createAuthChecker(),
      },
      config: { playground: false },
    });
    await server.start();
  }, 30_000);

  beforeEach(async () => {
    await sql`delete from products where id in (${alpha}, ${beta}, ${unpublished})`;
    await sql`insert into products (id, slug, name, summary, logo_url, published_at) values
      (${alpha}, 'alpha-tool', '알파 도구', '', '', '2026-01-01'),
      (${beta}, 'beta-tool', '베타 도구', '', '', '2026-01-01'),
      (${unpublished}, 'unpublished-tool', '미공개 도구', '', '', null)`;
  });

  afterEach(async () => {
    await sql`delete from products where id in (${alpha}, ${beta}, ${unpublished})`;
  });

  afterAll(async () => {
    await server?.stop();
    Container.reset(containerId);
    await sql?.end({ timeout: 5 });
  });

  async function run<Data extends Record<string, unknown> = Record<string, unknown>>(
    query: string,
    variables: Record<string, unknown>,
    role: Role
  ) {
    const result = await server.executeOperation<Data>(
      { query, variables },
      {
        contextValue: {
          getRoles: async () => (role === 'admin' ? [AuthRole.Admin] : []),
          getUserIdOrThrow: async () => {
            if (role !== 'anonymous') return 'work-example-editor';
            throw new Error('로그인하지 않았습니다.');
          },
        },
      }
    );
    if (result.body.kind !== 'single') throw new Error('단일 GraphQL 결과가 필요합니다.');
    return result.body.singleResult;
  }

  function save(input: Record<string, unknown>, role: Role = 'admin') {
    return run<{ saveWorkExample: AdminExample }>(saveExample, { input }, role);
  }

  async function persist(input: Record<string, unknown>) {
    const result = await save(input);
    expect(result.errors).toBeUndefined();
    return result.data!.saveWorkExample;
  }

  function updateList(productId: string, role: Role = 'admin') {
    return run(readAdmin, { productId }, role);
  }

  function publicList(kind: 'ROADMAP' | 'CONTRIBUTION_GUIDE' = 'ROADMAP') {
    return run(readPublic, { kind }, 'anonymous');
  }

  it('초안은 관리자에게만 보이며 같은 예시를 공개한 뒤 다시 비공개하거나 재공개할 수 있다', async () => {
    const draft = await persist(roadmap);
    expect(draft).toMatchObject({ kind: 'ROADMAP', titleKo: '분기별 로드맵', templateUrl: null, published: false });
    expect((await updateList(alpha)).data).toEqual({ adminWorkExamples: [draft] });
    expect((await publicList()).data).toEqual({ publicWorkExamples: [] });

    await persist({ ...roadmap, id: draft.id, templateUrl, published: true });
    expect((await publicList()).data).toEqual({
      publicWorkExamples: [
        {
          id: draft.id,
          titleKo: '분기별 로드맵',
          titleEn: 'Quarterly roadmap',
          descriptionKo: '분기별 목표와 진행 상황을 정리한 예시입니다.',
          descriptionEn: 'An example of tracking quarterly goals and progress.',
          exampleUrl: 'https://example.com/roadmap',
          templateUrl: 'https://example.com/templates/roadmap',
          productSlug: 'alpha-tool',
          productName: '알파 도구',
        },
      ],
    });

    await persist({ ...roadmap, id: draft.id, titleKo: '수정한 로드맵', templateUrl });
    expect((await publicList()).data).toEqual({ publicWorkExamples: [] });
    expect((await updateList(alpha)).data).toEqual({
      adminWorkExamples: [{ ...draft, titleKo: '수정한 로드맵', templateUrl }],
    });

    await persist({ ...roadmap, id: draft.id, titleKo: '수정한 로드맵', templateUrl: null, published: true });
    expect((await publicList()).data).toEqual({
      publicWorkExamples: [expect.objectContaining({ id: draft.id, titleKo: '수정한 로드맵', templateUrl: null })],
    });
  });

  it('예시를 유형별로 보여 주되 연결 상품이 미공개·공개 중지·삭제 상태면 보여 주지 않는다', async () => {
    const betaRoadmap = await persist({ ...roadmap, productId: beta, titleKo: '베타 로드맵', published: true });
    const alphaRoadmap = await persist({ ...roadmap, published: true });
    const guide = await persist({
      ...roadmap,
      productId: beta,
      kind: 'CONTRIBUTION_GUIDE',
      titleKo: '베타 기여 가이드',
      exampleUrl: 'https://example.com/contributing',
      published: true,
    });
    const hidden = await persist({
      ...roadmap,
      productId: unpublished,
      titleKo: '미공개 도구 로드맵',
      published: true,
    });

    const alphaResult = expect.objectContaining({ id: alphaRoadmap.id, productSlug: 'alpha-tool' });
    const betaResult = expect.objectContaining({ id: betaRoadmap.id, productSlug: 'beta-tool' });
    const hiddenResult = expect.objectContaining({ id: hidden.id, productSlug: 'unpublished-tool' });
    const guideResult = expect.objectContaining({ id: guide.id, productSlug: 'beta-tool' });
    expect((await updateList(unpublished)).data).toEqual({ adminWorkExamples: [hidden] });
    expect((await publicList()).data).toEqual({ publicWorkExamples: [alphaResult, betaResult] });
    expect((await publicList('CONTRIBUTION_GUIDE')).data).toEqual({ publicWorkExamples: [guideResult] });

    await sql`update products set published_at = '2026-02-01' where id = ${unpublished}`;
    expect((await publicList()).data).toEqual({ publicWorkExamples: [alphaResult, betaResult, hiddenResult] });
    await sql`update products set published_at = null where id = ${unpublished}`;
    expect((await publicList()).data).toEqual({ publicWorkExamples: [alphaResult, betaResult] });

    await sql`update products set visibility_paused = true where id = ${beta}`;
    expect((await publicList()).data).toEqual({ publicWorkExamples: [alphaResult] });
    expect((await publicList('CONTRIBUTION_GUIDE')).data).toEqual({ publicWorkExamples: [] });
    expect((await updateList(beta)).data).toEqual({ adminWorkExamples: expect.arrayContaining([betaRoadmap, guide]) });

    await sql`update products set visibility_paused = false where id = ${beta}`;
    expect((await publicList('CONTRIBUTION_GUIDE')).data).toEqual({ publicWorkExamples: [guideResult] });
    await sql`delete from products where id = ${beta}`;
    expect((await publicList()).data).toEqual({ publicWorkExamples: [alphaResult] });
    expect((await publicList('CONTRIBUTION_GUIDE')).data).toEqual({ publicWorkExamples: [] });
    expect(await sql`select id from work_examples where product_id = ${beta}`).toEqual([]);
  });

  it('같은 상품의 여러 공개 예시는 입력 순서와 무관하게 식별자 순서로 제공한다', async () => {
    const laterId = '01KDBW88QYQCZ3V2MR9P2901T2';
    const earlierId = '01KDBW88QYQCZ3V2MR9P2901T1';
    await sql`insert into work_examples
      (id, product_id, kind, title_ko, title_en, description_ko, description_en, example_url, published)
      values
        (${laterId}, ${alpha}, 'ROADMAP', '나중 식별자', 'Later', '설명', 'Description',
         'https://example.com/later', true),
        (${earlierId}, ${alpha}, 'ROADMAP', '이른 식별자', 'Earlier', '설명', 'Description',
         'https://example.com/earlier', true)`;
    const response = await run<{ publicWorkExamples: { id: string }[] }>(readPublic, { kind: 'ROADMAP' }, 'anonymous');
    expect(response.errors).toBeUndefined();
    expect(response.data!.publicWorkExamples.map(example => example.id)).toEqual([earlierId, laterId]);
  });

  it('DB도 존재하지 않는 상품, 정의되지 않은 유형, null 공개 상태를 거부한다', async () => {
    const insert = (productId: string, kind: string, published: boolean | null) => sql`
      insert into work_examples
        (id, product_id, kind, title_ko, title_en, description_ko, description_en, example_url, published)
      values
        ('invalid-example', ${productId}, ${kind}, '제목', 'Title', '설명', 'Description',
         'https://example.com/example', ${published})`;
    await expect(insert('missing-product', 'ROADMAP', true)).rejects.toMatchObject({ code: '23503' });
    await expect(insert(alpha, 'UNKNOWN', true)).rejects.toMatchObject({ code: '22P02' });
    await expect(insert(alpha, 'ROADMAP', null)).rejects.toMatchObject({ code: '23502' });
    expect((await updateList(alpha)).data).toEqual({ adminWorkExamples: [] });
  });

  it('비관리자는 초안 목록을 보거나 예시를 생성·수정할 수 없다', async () => {
    const draft = await persist(roadmap);
    for (const role of ['anonymous', 'user'] as const) {
      expect((await updateList(alpha, role)).errors).toMatchObject([unauthorized]);
      expect((await save({ ...roadmap, published: true }, role)).errors).toMatchObject([unauthorized]);
      expect((await save({ ...roadmap, id: draft.id, published: true }, role)).errors).toMatchObject([unauthorized]);
    }
    expect((await updateList(alpha)).data).toEqual({ adminWorkExamples: [draft] });
    expect((await publicList()).data).toEqual({ publicWorkExamples: [] });
  });

  it('상품별 목록을 제공하고 다른 상품의 예시나 없는 예시를 덮어쓰지 않는다', async () => {
    const alphaExample = await persist(roadmap);
    expect((await updateList(beta)).data).toEqual({ adminWorkExamples: [] });
    const betaExample = await persist({ ...roadmap, productId: beta, titleKo: '다른 상품의 로드맵' });

    const notFound = [{ extensions: { code: 'NOT_FOUND' } }];
    expect((await save({ ...roadmap, id: alphaExample.id, productId: beta, published: true })).errors).toMatchObject(
      notFound
    );
    expect((await save({ ...roadmap, id: 'missing-example' })).errors).toMatchObject(notFound);
    expect((await save({ ...roadmap, productId: 'missing-product' })).errors).toMatchObject(notFound);
    expect((await updateList('missing-product')).errors).toMatchObject(notFound);
    expect((await updateList(alpha)).data).toEqual({ adminWorkExamples: [alphaExample] });
    expect((await updateList(beta)).data).toEqual({ adminWorkExamples: [betaExample] });
  });

  it('빈 현지화 문구, 잘못된 입력 및 HTTPS·사용자 정보 규칙에 어긋난 URL은 저장하지 않는다', async () => {
    for (const invalid of [
      { titleKo: ' ' },
      { descriptionEn: ' ' },
      { productId: '' },
      { id: ' ' },
      { kind: 'UNKNOWN' },
      { published: null },
      { exampleUrl: 'http://example.com/guide' },
      { exampleUrl: '//example.com/guide' },
      { exampleUrl: 'https://[malformed' },
      { exampleUrl: 'https://user:password@example.com/guide' },
      { exampleUrl: 'https://@example.com/guide' },
      { templateUrl: 'javascript:alert(1)' },
      { templateUrl: 'https://:password@example.com/template' },
    ]) {
      expect((await save({ ...roadmap, ...invalid })).errors, JSON.stringify(invalid)).toMatchObject([
        { extensions: { code: 'BAD_USER_INPUT' } },
      ]);
    }
    expect((await updateList(alpha)).data).toEqual({ adminWorkExamples: [] });
  });

  it('공개 예시 타입으로 상품 식별자와 관리자 전용 필드를 요청할 수 없다', async () => {
    const response = await run('{ publicWorkExamples(kind: ROADMAP) { productId kind published } }', {}, 'anonymous');
    expect(response.errors?.map(error => error.extensions?.code)).toEqual([
      'GRAPHQL_VALIDATION_FAILED',
      'GRAPHQL_VALIDATION_FAILED',
      'GRAPHQL_VALIDATION_FAILED',
    ]);
  });
});
