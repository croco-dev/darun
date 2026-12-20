import 'reflect-metadata';
import {
  PostgresqlProductFlowRepository,
  PostgresqlProductRepository,
  PostgresqlProductScreenshotRepository,
} from '@darun/products-datasource';
import {
  CreateProductFlow,
  type ProductFlowStep,
  DeleteProductFlow,
  GetAdminProductFlow,
  GetAdminProductFlows,
  GetProduct,
  GetVisualFlows,
  GetVisualFlowById,
  GetProductScreenshots,
  UpdateProductFlow,
} from '@darun/products-domain';
import { ProductFlowMutationResolver, VisualFlowQueryResolver } from '@darun/products-feature/server';
import { AuthRole, createAuthChecker, createServer, type GraphQLContext } from '@darun/utils-apollo-server';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres, { type Sql } from 'postgres';
import { Container } from 'typedi';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { FlowMatchesDocument, VisualFlowsOnExplorerDocument } from '../../../libs/__generated__/graphql';
import { ProductContentSyncRegistrarToken } from '../../../libs/products/datasource/src/repositories/productContentSync';
import { registerProductContentSync } from '../src/adapters/PostgresqlProductContentSync';

const url = process.env.ADMIN_FLOW_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const flowId = (index: number) => String(index).padStart(26, '0');
const coverId = '01AAAAAAAAAAAAAAAAAAAAAAA1';

suite('관리자 상품의 플로 목록과 편집 상세', () => {
  let client: Sql;
  let server: ReturnType<typeof createServer>;
  const queries: { sql: string; params: unknown[] }[] = [];

  beforeAll(async () => {
    const target = new URL(url!);
    if (
      !['localhost', '127.0.0.1'].includes(target.hostname) ||
      target.pathname !== '/darun_admin_flows' ||
      !['postgres:', 'postgresql:'].includes(target.protocol) ||
      target.search ||
      target.hash
    ) {
      throw new Error('Requires isolated local darun_admin_flows database');
    }
    vi.stubEnv('CURSOR_SIGNATURE_SECRET', 'admin-flow-fixture-secret');
    vi.stubEnv('VISUAL_FLOW_WRITES_ENABLED', 'true');
    Container.set(ProductContentSyncRegistrarToken, { register: registerProductContentSync });
    client = postgres(url!, { max: 2, connect_timeout: 5 });
    await migrate(drizzle(client), { migrationsFolder: resolve(__dirname, '../scripts/migrations') });
    await client`delete from products where id in ('admin-draft', 'admin-other')`;
    await client`delete from product_screenshots where id in (${coverId}, 'second-shot', 'other-shot')`;
    await client`insert into products (id, slug, name, summary, logo_url) values
      ('admin-draft', 'admin-draft', 'Draft app', '', ''),
      ('admin-other', 'admin-other', 'Other app', '', '')`;
    await client`insert into product_screenshots (id, product_id, image_url, image_alt) values
      (${coverId}, 'admin-draft', '/cover.png', 'Draft cover'),
      ('second-shot', 'admin-draft', '/step.png', 'Draft step'),
      ('other-shot', 'admin-other', '/other.png', 'Other cover')`;
    await client`insert into product_flows (id, product_id, title, description, platform, flow_type)
      select lpad(i::text, 26, '0'), case when i = 0 then 'admin-other' else 'admin-draft' end,
        'Flow ' || i, repeat('unselected body ', 1000), 'WEB', 'SEARCH'
      from generate_series(0, 103) i order by (i * 37) % 104`;
    await client`insert into product_flow_steps (flow_id, screenshot_id, position, caption)
      select id, ${coverId}, 0, 'First step' from product_flows where product_id = 'admin-draft'
      union all
      select id, 'second-shot', 1, 'Second step' from product_flows where product_id = 'admin-draft'
      union all
      select id, 'other-shot', 0, '' from product_flows where product_id = 'admin-other'`;

    const db = drizzle(client, { logger: { logQuery: (sql, params) => queries.push({ sql, params }) } });
    const flows = new PostgresqlProductFlowRepository(db);
    const getProduct = new GetProduct(new PostgresqlProductRepository(db));
    const getScreenshots = new GetProductScreenshots(new PostgresqlProductScreenshotRepository(db));
    const queryResolver = new VisualFlowQueryResolver(
      new GetVisualFlows(flows),
      new GetVisualFlowById(flows),
      new GetAdminProductFlows(flows, getProduct),
      new GetAdminProductFlow(flows),
      undefined!,
      getScreenshots
    );
    const mutationResolver = new ProductFlowMutationResolver(
      getProduct,
      getScreenshots,
      new CreateProductFlow(flows),
      new UpdateProductFlow(flows),
      new DeleteProductFlow(flows)
    );
    server = createServer({
      options: {
        resolvers: [VisualFlowQueryResolver, ProductFlowMutationResolver],
        authChecker: createAuthChecker(),
        container: { get: resolver => (resolver === ProductFlowMutationResolver ? mutationResolver : queryResolver) },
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

  beforeEach(() => {
    queries.length = 0;
  });

  function contextValue(admin = true): GraphQLContext {
    return {
      requestId: 'fixture',
      getUserId: async () => (admin ? 'fixture-admin' : undefined),
      getUserIdOrThrow: async () => 'fixture-admin',
      getRoles: async () => (admin ? [AuthRole.Admin] : []),
    };
  }

  it('관리자에게만 플로 분기 생성 가능 여부를 알린다', async () => {
    const capability = async (admin: boolean) => {
      const result = await server.executeOperation(
        { query: '{canCreateFlowBranches}' },
        { contextValue: contextValue(admin) }
      );
      if (result.body.kind !== 'single') throw new Error('Expected one GraphQL result');
      return result.body.singleResult;
    };
    expect((await capability(false)).errors).toBeDefined();
    expect((await capability(true)).data).toEqual({ canCreateFlowBranches: true });
    vi.stubEnv('VISUAL_FLOW_WRITES_ENABLED', 'false');
    try {
      expect((await capability(true)).data).toEqual({ canCreateFlowBranches: false });
    } finally {
      vi.stubEnv('VISUAL_FLOW_WRITES_ENABLED', 'true');
    }
  });

  it('익명 플로 검색은 공개된 제목과 단계만 세 건까지 반환한다', async () => {
    async function search(query: string, explorer = false) {
      const result = await server.executeOperation(
        explorer
          ? { query: VisualFlowsOnExplorerDocument, variables: { query, first: 24 } }
          : { query: FlowMatchesDocument, variables: { query } },
        { contextValue: contextValue(false) }
      );
      if (result.body.kind !== 'single') throw new Error('Expected one GraphQL result');
      expect(result.body.singleResult.errors).toBeUndefined();
      return result.body.singleResult.data?.visualFlows;
    }
    expect(await search('Second')).toEqual({ edges: [] });
    await client`update products set published_at=now() where id='admin-draft'`;
    try {
      expect(await search('Second')).toMatchObject({
        edges: [103, 102, 101].map(i => ({ node: { id: flowId(i), matchedStep: 2 } })),
      });
      expect(await search('Flow 103')).toMatchObject({
        edges: [{ node: { id: flowId(103), matchedStep: null } }],
      });
      expect(await search('unselected body')).toEqual({ edges: [] });
      expect(await search('unselected body', true)).toMatchObject({ totalCount: 103 });
      expect(await search('Second', true)).toMatchObject({
        totalCount: 103,
        edges: expect.arrayContaining([
          { node: expect.objectContaining({ id: flowId(103), matchedStep: 2 }), cursor: expect.any(String) },
        ]),
      });
    } finally {
      await client`update products set published_at=null where id='admin-draft'`;
    }
  });

  async function executePage(variables: { slug: string; after?: string | null }, admin = true, first?: number) {
    const result = await server.executeOperation<{
      adminProductFlowSummaries: {
        edges: { node: { id: string } }[];
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
      };
    }>(
      {
        query: `query($slug: String!, $after: String${first === undefined ? '' : ', $first: Int!'}) {
          adminProductFlowSummaries(productSlug: $slug, after: $after${first === undefined ? '' : ', first: $first'}) {
            edges { node { id title platform flowType stepCount coverScreenshot { id imageUrl imageAlt } } }
            pageInfo { hasNextPage endCursor }
          }
        }`,
        variables: { ...variables, first },
      },
      { contextValue: contextValue(admin) }
    );
    if (result.body.kind !== 'single') throw new Error('Expected one GraphQL result');
    return result.body.singleResult;
  }

  async function readPage(after?: string | null, first?: number) {
    const { errors, data } = await executePage({ slug: 'admin-draft', after }, true, first);
    expect(errors).toBeUndefined();
    return data!.adminProductFlowSummaries;
  }

  it('미발행 상품의 첫 조회는 SQL 한 번으로 필요한 카드 24개만 반환한다', async () => {
    const page = await readPage();
    expect(page.edges.map(edge => edge.node.id)).toEqual(Array.from({ length: 24 }, (_, i) => flowId(i + 1)));
    expect(page.edges[0].node).toMatchObject({
      title: 'Flow 1',
      platform: 'WEB',
      flowType: 'SEARCH',
      stepCount: 2,
      coverScreenshot: { id: coverId, imageUrl: '/cover.png', imageAlt: 'Draft cover' },
    });
    expect(page.pageInfo).toEqual(expect.objectContaining({ hasNextPage: true, endCursor: expect.any(String) }));
    expect(queries).toHaveLength(1);
    const [{ sql, params }] = queries;
    expect(sql).toMatch(/order by "product_flows"\."id" asc limit \$\d+/);
    expect(sql).not.toMatch(/"description"|"caption"/);
    expect(params).toContain(25);
  });

  it('최대 48개씩 오름차순으로 순회하고 정확히 채운 마지막 페이지에서 끝난다', async () => {
    const first = await readPage(null, 48);
    const second = await readPage(first.pageInfo.endCursor, 48);
    const last = await readPage(second.pageInfo.endCursor, 7);
    expect(first.edges).toHaveLength(48);
    expect(second.edges).toHaveLength(48);
    expect(last.edges).toHaveLength(7);
    expect([...first.edges, ...second.edges, ...last.edges].map(edge => edge.node.id)).toEqual(
      Array.from({ length: 103 }, (_, i) => flowId(i + 1))
    );
    expect([first, second, last].map(page => page.pageInfo.hasNextPage)).toEqual([true, true, false]);
    expect(queries).toHaveLength(3);
    expect(queries[1].params).toContain(flowId(48));
    expect(queries[1].params).toContain(49);
    expect(queries[2].params).toContain(flowId(96));
  });

  it('상품이 없으면 빈 페이지이며, 권한이나 인자가 잘못되면 상품을 조회하지 않는다', async () => {
    const empty = await executePage({ slug: 'nonexistent' });
    expect(empty.errors).toBeUndefined();
    expect(empty.data?.adminProductFlowSummaries).toMatchObject({
      edges: [],
      pageInfo: { hasNextPage: false, endCursor: null },
    });

    queries.length = 0;
    const denied = await executePage({ slug: 'admin-draft' }, false);
    expect(denied.errors?.[0].extensions?.code).toBe('UNAUTHORIZED');
    for (const first of [0, 49]) {
      const result = await executePage({ slug: 'admin-draft' }, true, first);
      expect(result.errors?.[0].extensions?.code).toBe('product/invalid-args');
    }
    const invalidCursor = await executePage({ slug: 'admin-draft', after: 'tampered' });
    expect(invalidCursor.errors?.[0].extensions?.code).toBe('product/invalid-args');
    expect(queries).toEqual([]);
  });

  it('편집 상세는 미발행 상품의 전체 설명과 순서가 지정된 단계를 유지한다', async () => {
    const result = await server.executeOperation(
      {
        query: `query($id: String!) {
          adminProductFlow(id: $id) {
            description
            steps { position caption screenshot { id } }
          }
        }`,
        variables: { id: flowId(1) },
      },
      { contextValue: contextValue() }
    );
    if (result.body.kind !== 'single') throw new Error('Expected one GraphQL result');
    expect(result.body.singleResult.errors).toBeUndefined();
    expect(result.body.singleResult.data).toEqual({
      adminProductFlow: {
        description: 'unselected body '.repeat(1000),
        steps: [
          { position: 0, caption: 'First step', screenshot: { id: coverId } },
          { position: 1, caption: 'Second step', screenshot: { id: 'second-shot' } },
        ],
      },
    });
  });

  async function createFlow(
    input: {
      productSlug: string;
      title: string;
      requestId?: string;
      steps: Array<{ screenshotId: string; caption: string }>;
    },
    admin = true
  ) {
    const result = await server.executeOperation<{ createProductFlow: { flow: { id: string } } }>(
      {
        query: `mutation($input: CreateProductFlowInput!) { createProductFlow(input: $input) { flow { id } } }`,
        variables: { input: { description: '', platform: 'WEB', flowType: 'SEARCH', ...input } },
      },
      { contextValue: contextValue(admin) }
    );
    if (result.body.kind !== 'single') throw new Error('Expected one GraphQL result');
    return result.body.singleResult;
  }

  async function createRegistrationFixture() {
    const productSlug = randomUUID().slice(0, 26);
    const steps = ['first', 'second'].map(caption => ({ screenshotId: randomUUID().slice(0, 26), caption }));
    await client`insert into products (id, slug, name, summary, logo_url, published_at)
      values (${productSlug}, ${productSlug}, 'Flow registration fixture', '', '', now())`;
    for (const step of steps) {
      await client`insert into product_screenshots (id, product_id, image_url, image_alt, platform)
        values (${step.screenshotId}, ${productSlug}, '/step.png', ${step.caption}, 'WEB')`;
    }
    return { productSlug, title: 'Retryable flow', steps, requestId: randomUUID() };
  }

  async function deleteRegistrationFixture(productId: string) {
    await client.begin(async tx => {
      await tx`delete from product_content_sync_intents where product_id = ${productId}`;
      await tx`delete from products where id = ${productId}`;
      await tx`delete from product_screenshots where product_id = ${productId}`;
    });
  }

  it('공개된 인접 화면만 찾고 순서가 바뀌면 기존 스터디가 다른 화면으로 옮겨가지 않는다', async () => {
    const input = await createRegistrationFixture();
    const [a, b] = input.steps;
    const c = { screenshotId: randomUUID().slice(0, 26), caption: '목록' };
    const study = {
      studyTargetScreenshotId: b.screenshotId,
      studyQuestion: '다음 단계는?',
      studyExplanation: '결제 화면입니다.',
    };
    try {
      await client`update product_screenshots set screen_type = case when id = ${a.screenshotId} then 'SIGN_UP' else 'CHECKOUT' end where product_id = ${input.productSlug}`;
      await client`insert into product_screenshots (id,product_id,image_url,image_alt,platform,screen_type) values (${c.screenshotId},${input.productSlug},'/list.png','목록','WEB','LIST')`;
      const created = await createFlow({ ...input, steps: [c, { ...a, ...study }, b] });
      expect(created.errors).toBeUndefined();
      const id = created.data!.createProductFlow.flow.id;
      async function execute(query: string, steps?: ProductFlowStep[]) {
        const result = await server.executeOperation(
          {
            query,
            variables: {
              slug: input.productSlug,
              id,
              input: { id, title: input.title, description: '', platform: 'WEB', flowType: 'SEARCH', steps },
            },
          },
          { contextValue: contextValue(!!steps) }
        );
        if (result.body.kind !== 'single') throw new Error('Expected one GraphQL result');
        return result.body.singleResult;
      }
      const search = `query($slug:String!){visualFlows(productSlug:$slug, fromScreenType:SIGN_UP,toScreenType:CHECKOUT){totalCount edges{node{id matchedStep}}}}`;
      const read = `query($id:String!){visualFlow(id:$id){steps{studyQuestion studyExplanation studyTargetScreenshotId}}}`;
      const update = `mutation($input:UpdateProductFlowInput!){updateProductFlow(input:$input){flow{id}}}`;
      const empty = { visualFlows: { totalCount: 0, edges: [] } };
      expect((await execute(search)).data).toEqual({
        visualFlows: { totalCount: 1, edges: [{ node: { id, matchedStep: 2 } }] },
      });
      expect((await execute(read)).data).toMatchObject({ visualFlow: { steps: [{}, study, {}] } });
      await client`update product_screenshots set image_url = '' where id = ${c.screenshotId}`;
      const withCover = search.replace('id matchedStep', 'id matchedStep coverScreenshot { id }');
      expect((await execute(withCover)).data).toEqual({
        visualFlows: {
          totalCount: 1,
          edges: [{ node: { id, matchedStep: 2, coverScreenshot: { id: a.screenshotId } } }],
        },
      });
      await client`update product_screenshots set image_url = '/list.png' where id = ${c.screenshotId}`;
      await client`update product_screenshots set image_url = ' ' where id = ${b.screenshotId}`;
      expect((await execute(search)).data).toEqual(empty);
      await client`update product_screenshots set image_url = '/b.png' where id = ${b.screenshotId}`;
      await client`update products set visibility_paused = true where id = ${input.productSlug}`;
      expect((await execute(search)).data).toEqual(empty);
      await client`update products set visibility_paused = false where id = ${input.productSlug}`;
      expect((await execute(update, [a, b, c])).errors).toBeUndefined();
      expect((await execute(read)).data).toMatchObject({ visualFlow: { steps: [study, {}, {}] } });
      expect((await execute(update, [a, c, b])).errors).toBeUndefined();
      expect((await execute(update, [a, b, c])).errors).toBeUndefined();
      expect((await execute(search)).data).toEqual({
        visualFlows: { totalCount: 1, edges: [{ node: { id, matchedStep: 1 } }] },
      });
      expect((await execute(read)).data).toMatchObject({ visualFlow: { steps: [{ studyQuestion: null }, {}, {}] } });
      expect((await execute(update, [{ ...a, ...study }, c, b])).errors?.[0].extensions?.code).toBe(
        'product-flow/invalid-args'
      );
      for (const steps of [
        [a, c, b],
        [b, a, c],
        [{ ...c, branchLabel: '분기', branchTargetScreenshotId: b.screenshotId }, a, b],
      ]) {
        expect((await execute(update, steps)).errors).toBeUndefined();
        expect((await execute(search)).data).toEqual(empty);
        expect((await execute(read)).data).toEqual({
          visualFlow: {
            steps: steps.map(() => ({ studyQuestion: null, studyExplanation: null, studyTargetScreenshotId: null })),
          },
        });
      }
    } finally {
      await deleteRegistrationFixture(input.productSlug);
    }
  });

  it('공개 분기는 재정렬과 구버전 편집에서 화면을 유지하고 잘못된 변경은 반영하지 않는다', async () => {
    const input = await createRegistrationFixture();
    try {
      const [start, success] = input.steps;
      const extra = ['거절', '재시도'].map(caption => ({ screenshotId: randomUUID().slice(0, 26), caption }));
      for (const step of extra) {
        await client`insert into product_screenshots (id, product_id, image_url, image_alt, platform)
          values (${step.screenshotId}, ${input.productSlug}, '/step.png', ${step.caption}, 'WEB')`;
      }
      const [denied, retry] = extra;
      const branch = { branchLabel: '승인 거절', branchTargetScreenshotId: denied.screenshotId };
      const steps = [{ ...start, ...branch }, success, denied, retry];
      const created = await createFlow({ ...input, steps });
      expect(created.errors).toBeUndefined();
      const id = created.data!.createProductFlow.flow.id;
      const changed = [{ ...steps[0], branchLabel: '취소' }, ...steps.slice(1)];
      expect((await createFlow({ ...input, steps: changed })).errors?.[0].extensions?.code).toBe(
        'IDEMPOTENCY_KEY_CONFLICT'
      );
      async function update(next: ProductFlowStep[]) {
        const result = await server.executeOperation(
          {
            query: 'mutation($input: UpdateProductFlowInput!) { updateProductFlow(input: $input) { flow { id } } }',
            variables: {
              input: { id, title: input.title, description: '', platform: 'WEB', flowType: 'SEARCH', steps: next },
            },
          },
          { contextValue: contextValue(true) }
        );
        if (result.body.kind !== 'single') throw new Error('Expected one GraphQL result');
        return result.body.singleResult;
      }
      async function read(admin: boolean) {
        const result = await server.executeOperation(
          {
            query: `query($id: String!) { flow: ${admin ? 'adminProductFlow' : 'visualFlow'}(id: $id) { steps { branchLabel branchTargetScreenshotId screenshot { id } } } }`,
            variables: { id },
          },
          { contextValue: contextValue(admin) }
        );
        if (result.body.kind !== 'single') throw new Error('Expected one GraphQL result');
        expect(result.body.singleResult.errors).toBeUndefined();
        return result.body.singleResult.data;
      }
      expect(await read(false)).toMatchObject({ flow: { steps: [branch, {}, {}, {}] } });
      const revision = async () =>
        (await client`select content_revision, presentation_revision from products where id = ${input.productSlug}`)[0];
      const before = await revision();
      expect((await update(changed)).errors).toBeUndefined();
      const after = await revision();
      expect(await read(false)).toMatchObject({ flow: { steps: [{ ...branch, branchLabel: '취소' }, {}, {}, {}] } });
      expect(after.content_revision).toBe(before.content_revision);
      expect(after.presentation_revision).not.toBe(before.presentation_revision);
      expect((await update(steps)).errors).toBeUndefined();
      expect((await update([start, success, retry, denied])).errors).toBeUndefined();
      for (const invalid of [
        [start, success, retry],
        [steps[0], { ...success, branchLabel: '다시', branchTargetScreenshotId: retry.screenshotId }, denied, retry],
        [
          { ...start, ...branch, branchTargetScreenshotId: retry.screenshotId },
          { ...success, ...branch, branchTargetScreenshotId: retry.screenshotId },
          denied,
          retry,
        ],
        [denied, success, start, retry],
        [start, denied, success, retry],
        [{ ...start, ...branch, branchLabel: ' ' }, success, denied],
      ]) {
        expect((await update(invalid)).errors?.[0].extensions?.code).toBe('product-flow/invalid-args');
      }
      for (const admin of [true, false])
        expect(await read(admin)).toMatchObject({
          flow: { steps: [branch, {}, {}, { screenshot: { id: denied.screenshotId } }] },
        });
      expect(
        (await update([{ ...start, branchLabel: null, branchTargetScreenshotId: null }, success])).errors
      ).toBeUndefined();
      expect(await read(false)).toMatchObject({
        flow: { steps: [{ branchLabel: null, branchTargetScreenshotId: null }, {}] },
      });
    } finally {
      await deleteRegistrationFixture(input.productSlug);
    }
  });

  it('동일한 동시 요청과 응답 유실 후 재시도는 플로 ID와 동기화 효과를 한 번만 확정한다', async () => {
    const input = await createRegistrationFixture();
    try {
      const [first, simultaneous] = await Promise.all([createFlow(input), createFlow(input)]);
      expect(first.errors).toBeUndefined();
      expect(simultaneous.errors).toBeUndefined();
      const id = first.data?.createProductFlow.flow.id;
      expect(id).toEqual(expect.any(String));
      expect(simultaneous.data?.createProductFlow.flow.id).toBe(id);
      expect((await createFlow(input)).data?.createProductFlow.flow.id).toBe(id);
      expect(await client`select id from product_flows where product_id = ${input.productSlug}`).toEqual([{ id }]);
      expect(
        await client`select screenshot_id, caption from product_flow_steps where flow_id = ${id} order by position`
      ).toEqual(input.steps.map(({ screenshotId, caption }) => ({ screenshot_id: screenshotId, caption })));
      expect(await client`select content_revision::text from products where id = ${input.productSlug}`).toEqual([
        { content_revision: '1' },
      ]);
      expect(
        await client`select kind from product_content_sync_intents where product_id = ${input.productSlug}`
      ).toEqual([{ kind: 'search' }]);
    } finally {
      await deleteRegistrationFixture(input.productSlug);
    }
  });

  it('다른 대상이나 입력에 같은 등록 ID를 사용하면 거절하고 별도의 등록은 허용한다', async () => {
    const input = await createRegistrationFixture();
    const other = await createRegistrationFixture();
    try {
      const first = await createFlow(input);
      expect(first.errors).toBeUndefined();
      const id = first.data?.createProductFlow.flow.id;
      expect(id).toEqual(expect.any(String));
      for (const conflict of [
        { ...input, steps: [...input.steps].reverse() },
        { ...input, productSlug: other.productSlug },
      ]) {
        const result = await createFlow(conflict);
        expect(result.errors?.[0].extensions?.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
        expect(result.data).toBeNull();
      }
      expect(await client`select id from product_flows where product_id = ${other.productSlug}`).toEqual([]);
      expect(await client`select id from product_flows where product_id = ${input.productSlug}`).toEqual([{ id }]);

      const separate = await createFlow({ ...input, requestId: randomUUID() });
      expect(separate.errors).toBeUndefined();
      expect(separate.data?.createProductFlow.flow.id).toEqual(expect.any(String));
      expect(separate.data?.createProductFlow.flow.id).not.toBe(id);
      const legacy = await createFlow({ ...input, requestId: undefined });
      expect(legacy.errors).toBeUndefined();
      expect(await client`select id from product_flows where product_id = ${input.productSlug}`).toHaveLength(3);
    } finally {
      await deleteRegistrationFixture(input.productSlug);
      await deleteRegistrationFixture(other.productSlug);
    }
  });

  it('실패한 등록은 재시도를 막지 않고 삭제된 플로의 재시도는 플로를 다시 만들지 않는다', async () => {
    const input = await createRegistrationFixture();
    try {
      const denied = await createFlow(input, false);
      expect(denied.errors?.[0].extensions?.code).toBe('UNAUTHORIZED');
      const malformed = await createFlow({ ...input, requestId: 'invalid' });
      expect(malformed.errors?.[0].extensions?.code).toBe('product-flow/invalid-args');
      const invalid = await createFlow({
        ...input,
        steps: [input.steps[0], { screenshotId: 'missing', caption: '' }],
      });
      expect(invalid.errors?.[0].extensions?.code).toBe('product-flow/invalid-args');
      expect(await client`select id from product_flows where product_id = ${input.productSlug}`).toEqual([]);

      const created = await createFlow(input);
      expect(created.errors).toBeUndefined();
      await client`delete from product_flows where id = ${created.data?.createProductFlow.flow.id}`;
      const replay = await createFlow(input);
      expect(replay.errors?.[0].extensions?.code).toBe('product-flow/not-found');
      expect(await client`select id from product_flows where product_id = ${input.productSlug}`).toEqual([]);
    } finally {
      await deleteRegistrationFixture(input.productSlug);
    }
  });
});
