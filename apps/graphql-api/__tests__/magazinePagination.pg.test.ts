import 'reflect-metadata';
import { PosgresqlProfileRepository } from '@darun/accounts-datasource';
import { GetProfile } from '@darun/accounts-domain';
import { PostgresqlMagazineRepository } from '@darun/magazines-datasource';
import {
  CreateMagazine,
  EditMagazine,
  GetMagazine,
  GetMagazineList,
  GetPublishedMagazine,
  GetPublishedMagazineList,
  PublishMagazine,
} from '@darun/magazines-domain';
import { MagazineMutationResolver, MagazineQueryResolver } from '@darun/magazines-feature/server';
import { PostgresqlProductRepository } from '@darun/products-datasource';
import { AuthRole, createAuthChecker } from '@darun/utils-apollo-server';
import type { LlmClient } from '@darun/utils-llm';
import { sentryRequestRedaction } from '@darun/utils-sentry';
import * as Sentry from '@sentry/node';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import type { DocumentNode, GraphQLSchema } from 'graphql';
import postgres, { type Sql } from 'postgres';
import { buildSchema } from 'type-graphql';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import {
  PublishedMagazinesForRssDocument,
  type PublishedMagazinesForRssQuery,
} from '../../../libs/__generated__/graphql';
import { formatServerError } from '../../../libs/shared/utils-apollo-server/src/libs/createServer/formatError';
import { MagazineParagraphReviewer } from '../src/adapters/MagazineParagraphReviewer';
import { postgresqlMagazineProductCatalog } from '../src/adapters/PostgresqlMagazineProductCatalog';
import { PostgresqlMagazineQuestions } from '../src/adapters/PostgresqlMagazineQuestions';
import { MagazineProductsResolver } from '../src/app/graphql/MagazineProducts.resolver';
import { MagazineQuestionsResolver } from '../src/app/graphql/MagazineQuestions.resolver';
import { MagazineReviewResolver } from '../src/app/graphql/MagazineReview.resolver';
import { createGraphQLDiagnostics } from '../src/app/graphqlDiagnostics';

const { graphql } = createRequire(import.meta.url)('graphql') as typeof import('graphql');
const { ApolloServer } = createRequire(import.meta.url)('@apollo/server') as typeof import('@apollo/server');
const url = process.env.MAGAZINE_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
suite('공개·관리자 매거진 GraphQL 페이지와 선택 필드 SQL', () => {
  let client: Sql;
  let schema: GraphQLSchema;
  let server: InstanceType<typeof ApolloServer>;
  let queries: string[];
  let failProductReferences = false;
  const completion = vi.fn<LlmClient['completion']>();
  const previousSecret = process.env.CURSOR_SIGNATURE_SECRET;
  beforeAll(async () => {
    process.env.CURSOR_SIGNATURE_SECRET = 'magazine-pagination-fixture-secret';
    const target = new URL(url!);
    if (target.hostname !== '127.0.0.1' || target.pathname !== '/darun_magazine_pagination') {
      throw new Error('Requires isolated local darun_magazine_pagination database');
    }
    client = postgres(url!, { max: 2, connect_timeout: 5 });
    const db = drizzle(client, {
      logger: {
        logQuery(query) {
          queries.push(query);
          if (failProductReferences && query.includes('"magazine_product_references"')) {
            throw new Error('private fixture SQL details');
          }
        },
      },
    });
    await migrate(drizzle(client), {
      migrationsFolder: resolve(__dirname, '../scripts/migrations'),
    });
    await client`truncate magazine_questions, magazine_citations, magazine_prerequisites, magazine_product_references, magazines, profiles`;
    await client`insert into profiles (id,user_id,display_name) values ('author-a','user-a','작성자 A'), ('author-b','user-b','작성자 B')`;
    await client`insert into magazines (id,slug,title,author_id,background_image_url,content,published_at,created_at)
      select 'm-' || lpad(i::text,4,'0'), 'article-' || i, 'Article ' || i,
        case when i % 3 = 0 then 'missing-user' when i % 3 = 1 then 'user-a' else 'user-b' end,
        '', repeat('body-' || i,1000), case when i <= 257 then
          '2026-01-01 12:00:00'::timestamp + ((i % 5)::text || ' microseconds')::interval else null end,
        case when i = 260 then '2026-01-03'::timestamp else '2026-01-02'::timestamp end
      from generate_series(1,263) i`;
    const repo = new PostgresqlMagazineRepository(db, postgresqlMagazineProductCatalog);
    const getMagazine = new GetMagazine(repo);
    const resolver = new MagazineQueryResolver(
      new GetPublishedMagazine(repo),
      getMagazine,
      new GetProfile(new PosgresqlProfileRepository(db)),
      new GetMagazineList(repo),
      new GetPublishedMagazineList(repo)
    );
    const mutations = new MagazineMutationResolver(
      new CreateMagazine(repo),
      getMagazine,
      new PublishMagazine(repo),
      new EditMagazine(repo)
    );
    const featured = new MagazineProductsResolver(repo, new PostgresqlProductRepository(db));
    const questions = new MagazineQuestionsResolver(new PostgresqlMagazineQuestions(db));
    const review = new MagazineReviewResolver(
      repo,
      new MagazineParagraphReviewer({ completion } as unknown as LlmClient)
    );
    schema = await buildSchema({
      resolvers: [
        MagazineQueryResolver,
        MagazineMutationResolver,
        MagazineProductsResolver,
        MagazineQuestionsResolver,
        MagazineReviewResolver,
      ],
      authChecker: createAuthChecker(),
      container: {
        get: target =>
          target === MagazineReviewResolver
            ? review
            : target === MagazineQuestionsResolver
              ? questions
              : target === MagazineProductsResolver
                ? featured
                : target === MagazineMutationResolver
                  ? mutations
                  : resolver,
      },
    });
    server = new ApolloServer({
      schema,
      formatError: (formatted, error) => formatServerError(formatted, error, false),
    });
  }, 30_000);
  afterAll(async () => {
    if (previousSecret === undefined) delete process.env.CURSOR_SIGNATURE_SECRET;
    else process.env.CURSOR_SIGNATURE_SECRET = previousSecret;
    await server?.stop();
    await client?.end({ timeout: 5 });
  });

  it('같은 제출은 한 번만 받고 검토한 문구와 현재 발행된 답변만 원래 글에 표시한다', async () => {
    queries = [];
    vi.stubEnv('VOTE_IP_SALT', 'magazine-test');
    try {
      const run = (source: string, input?: object, admin = false, clientIp = '192.0.2.1', questionViewer?: string) =>
        graphql({
          schema,
          source,
          variableValues: { input },
          contextValue: { clientIp, questionViewer, getRoles: async () => (admin ? [AuthRole.Admin] : []) },
        });
      const submit = 'mutation($input:SubmitMagazineQuestionInput!){submitMagazineQuestion(input:$input)}';
      const input = { magazineId: 'm-0001', requestId: randomUUID(), question: '비공개 원문' };
      for (const invalid of [
        { question: ' ' },
        { question: '가'.repeat(301) },
        { magazineId: 'm-0260' },
        { requestId: 'bad' },
      ])
        expect((await run(submit, { ...input, ...invalid })).errors).toBeDefined();
      const results = await Promise.all([run(submit, input), run(submit, input, false, '192.0.2.2')]);
      for (const result of results) expect(result).toEqual({ data: { submitMagazineQuestion: true } });
      expect((await run(submit, { ...input, question: '다른 질문' })).errors).toBeDefined();
      const inbox = '{adminMagazineQuestions(magazineId:"m-0001"){items{id question revision}}}';
      expect((await run(inbox)).errors).toBeDefined();
      const rows = await run(inbox, undefined, true);
      expect(rows).toEqual({
        data: {
          adminMagazineQuestions: { items: [{ id: expect.any(String), question: input.question, revision: 0 }] },
        },
      });
      const [{ id }] = await client`select id from magazine_questions where request_id=${input.requestId}`;
      const review = 'mutation($input:ReviewMagazineQuestionInput!){reviewMagazineQuestion(input:$input)}';
      const link = {
        id,
        expectedRevision: 0,
        publicQuestion: '게스트 10명을 초대할 수 있나요?',
        answerSlug: 'article-2',
      };
      const answers = '{magazineAnswers(magazineId:"m-0001"){question title slug}}';
      expect((await run(review, link)).errors).toBeDefined();
      for (const invalid of [{ answerSlug: 'article-260' }, { answerSlug: 'article-1' }, { publicQuestion: ' ' }])
        expect((await run(review, { ...link, ...invalid }, true)).errors).toBeDefined();
      expect(await run(answers)).toEqual({ data: { magazineAnswers: [] } });
      expect(await run(review, link, true)).toEqual({ data: { reviewMagazineQuestion: true } });
      expect((await run(review, link, true)).errors).toBeDefined();
      expect(await run(answers)).toEqual({
        data: { magazineAnswers: [{ question: link.publicQuestion, title: 'Article 2', slug: 'article-2' }] },
      });
      expect(await run(answers.replace('m-0001', 'm-0002'))).toEqual({ data: { magazineAnswers: [] } });
      await client`update magazine_questions set answer_id='m-0260' where id=${id}`;
      expect(await run(answers)).toEqual({ data: { magazineAnswers: [] } });
      await client`update magazine_questions set answer_id='m-0002' where id=${id}`;
      const reviewed = '{adminMagazineQuestions(magazineId:"m-0001"){items{publicQuestion answerSlug revision}}}';
      const unlink = { ...link, expectedRevision: 1, answerSlug: null };
      for (const invalid of [{ publicQuestion: ' ' }, { publicQuestion: '가'.repeat(301) }])
        expect((await run(review, { ...unlink, ...invalid }, true)).errors).toBeDefined();
      expect(await run(review, unlink, true)).toEqual({ data: { reviewMagazineQuestion: true } });
      expect(await run(answers)).toEqual({ data: { magazineAnswers: [] } });
      expect(await run(reviewed, undefined, true)).toEqual({
        data: {
          adminMagazineQuestions: {
            items: [{ publicQuestion: link.publicQuestion, answerSlug: null, revision: 2 }],
          },
        },
      });
      const relink = { ...link, expectedRevision: 2, answerSlug: 'article-3' };
      expect(await run(review, relink, true)).toEqual({ data: { reviewMagazineQuestion: true } });
      expect(await run(answers)).toEqual({
        data: { magazineAnswers: [{ question: link.publicQuestion, title: 'Article 3', slug: 'article-3' }] },
      });
      expect(await run(review, { id, expectedRevision: 3, publicQuestion: null, answerSlug: null }, true)).toEqual({
        data: { reviewMagazineQuestion: true },
      });
      expect(await run(answers)).toEqual({ data: { magazineAnswers: [] } });
      expect(await run(reviewed, undefined, true)).toEqual({
        data: { adminMagazineQuestions: { items: [{ publicQuestion: null, answerSlug: null, revision: 4 }] } },
      });
      const burst = await Promise.all(
        Array.from({ length: 11 }, () => run(submit, { ...input, requestId: randomUUID() }, false, '192.0.2.3'))
      );
      expect(burst.filter(result => result.data?.submitMagazineQuestion)).toHaveLength(10);
      expect(await client`select count(*)::int as total from magazine_questions`).toEqual([{ total: 11 }]);
      const behindProxy = { ...input, requestId: randomUUID() };
      expect(await run(submit, behindProxy, false, '192.0.2.3', '2001:db8::1')).toEqual({
        data: { submitMagazineQuestion: true },
      });
      expect(
        (await run(submit, { ...input, requestId: randomUUID() }, false, '192.0.2.4', '192.0.2.3')).errors
      ).toBeDefined();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('질문을 받은 글을 답변으로 고르면 입력 오류로 알리고, 이전 revision은 계속 충돌로 처리한다', async () => {
    queries = [];
    const id = 'question-self';
    await client`insert into magazine_questions (id,magazine_id,request_id,question,sender_hash,public_question,answer_id,revision)
      values (${id},'m-0001',${randomUUID()},'비공개 원문','sender','공개 질문','m-0002',1)`;
    const review = async (answerSlug: string, expectedRevision: number) => {
      const response = await server.executeOperation(
        {
          query: 'mutation($input:ReviewMagazineQuestionInput!){reviewMagazineQuestion(input:$input)}',
          variables: { input: { id, expectedRevision, publicQuestion: '공개 질문', answerSlug } },
        },
        { contextValue: { getRoles: async () => [AuthRole.Admin] } }
      );
      if (response.body.kind !== 'single') throw new Error('Expected a single result');
      return response.body.singleResult;
    };
    const saved = () => client`select answer_id, revision from magazine_questions where id = ${id}`;
    try {
      const self = await review('article-1', 1);
      expect(self.errors).toMatchObject([
        {
          message: '질문을 받은 글은 답변으로 연결할 수 없습니다. 다른 발행 글의 주소를 입력해 주세요.',
          extensions: { code: 'magazine/invalid-args' },
        },
      ]);
      for (const outdated of [await review('article-1', 0), await review('article-3', 0)]) {
        expect(outdated.errors).toMatchObject([{ extensions: { code: 'magazine/revision-conflict' } }]);
      }
      expect(await saved()).toEqual([{ answer_id: 'm-0002', revision: 1 }]);

      expect((await review('article-3', 1)).data).toEqual({ reviewMagazineQuestion: true });
      expect(await saved()).toEqual([{ answer_id: 'm-0003', revision: 2 }]);
    } finally {
      await client`delete from magazine_questions where id = ${id}`;
    }
  });

  it('공개 제목만 검색하고 초안과 본문은 제외한다', async () => {
    queries = [];
    const search = (query: string) =>
      graphql({
        schema,
        source: 'query($query:String!){searchMagazineTitles(query:$query){slug}}',
        variableValues: { query },
        contextValue: {},
      });
    expect(await search('article 257')).toEqual({ data: { searchMagazineTitles: [{ slug: 'article-257' }] } });
    for (const query of ['Article 258', 'body-', '%'])
      expect(await search(query)).toEqual({ data: { searchMagazineTitles: [] } });
    const many = await search('Article');
    expect(many.data?.searchMagazineTitles).toHaveLength(3);
  });

  it('첫 목록은 본문·저자를 읽지 않고 기본 24건으로 제한한다', async () => {
    queries = [];
    const result = await graphql({
      schema,
      source: '{ publishedMagazines { edges { node { id slug publishedAt } } pageInfo { hasNextPage endCursor } } }',
      contextValue: {},
    });
    expect(result.errors).toBeUndefined();
    expect((result.data?.publishedMagazines as { edges: unknown[] }).edges).toHaveLength(24);
    expect(queries).toHaveLength(1);
    expect(queries[0]).not.toContain('"content"');
  });
  const executeListOperation = async (
    query: string | DocumentNode,
    variables?: Record<string, unknown>,
    roles = [AuthRole.Admin]
  ) => {
    const result = await server.executeOperation(
      { query, variables },
      { contextValue: { getRoles: async () => roles } }
    );
    if (result.body.kind !== 'single') throw new Error('Expected one GraphQL result');
    return result.body.singleResult;
  };
  const firstAdminPageIds = [
    'm-0260',
    ...Array.from({ length: 50 }, (_, i) => `m-${String(263 - i).padStart(4, '0')}`).filter(id => id !== 'm-0260'),
  ];

  it('관리자 카드 목록은 초안과 발행 글을 정렬해 반환하고 본문 열을 읽지 않는다', async () => {
    queries = [];
    // The legacy tempAllMagazines list stays in the schema until the admin list query replaces every caller.
    const result = await executeListOperation(
      `query LegacyMagazineList($page: Int!) {
        tempAllMagazines(page: $page) {
          totalCount
          totalPages
          magazines { id slug title summary backgroundImageUrl updatedAt publishedAt author { id name } }
        }
      }`,
      { page: 1 }
    );
    expect(result.errors).toBeUndefined();
    expect(result.data?.tempAllMagazines).toMatchObject({ totalCount: 263, totalPages: 6 });
    const { magazines } = result.data!.tempAllMagazines as { magazines: { id: string; publishedAt: string | null }[] };
    expect(magazines.map(({ id }) => id)).toEqual(firstAdminPageIds);
    expect(magazines[0].publishedAt).toBeNull();
    expect(magazines[6].publishedAt).not.toBeNull();
    const magazineQueries = queries.filter(query => query.includes('from "magazines"'));
    expect(magazineQueries).toHaveLength(2);
    expect(magazineQueries.filter(query => query.includes('"content"'))).toEqual([]);
  });

  it('관리자가 본문을 선택하면 초안·발행 글의 버전과 본문을 같은 목록 SQL로 읽는다', async () => {
    const source = `query($includeBody: Boolean!) {
      admin: tempAllMagazines(page: 1) { ...AdminPage }
      public: magazine(id: "m-0263") { id }
    }
    fragment AdminPage on MagazinePagination {
      items: magazines { id revision ...MagazineBody @include(if: $includeBody) }
    }
    fragment MagazineBody on Magazine { body: content }`;
    queries = [];
    const result = await executeListOperation(source, { includeBody: true });
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({
      admin: {
        items: firstAdminPageIds.map(id => ({ id, revision: 0, body: `body-${Number(id.slice(2))}`.repeat(1000) })),
      },
      public: null,
    });
    const magazineQueries = queries.filter(query => query.includes('from "magazines"'));
    expect(magazineQueries).toHaveLength(3);
    const pageQuery = magazineQueries.find(query => query.includes('order by'));
    expect(pageQuery).toContain('"revision"');
    expect(pageQuery).toContain('"content"');

    queries = [];
    const withoutBody = await executeListOperation(source, { includeBody: false });
    expect(withoutBody.errors).toBeUndefined();
    expect(withoutBody.data).toEqual({
      admin: { items: firstAdminPageIds.map(id => ({ id, revision: 0 })) },
      public: null,
    });
    expect(queries.find(query => query.includes('order by'))).not.toContain('"content"');

    queries = [];
    const denied = await executeListOperation('{ tempAllMagazines(page: 1) { magazines { content } } }', undefined, []);
    expect(denied.data).toBeNull();
    expect(denied.errors).toHaveLength(1);
    expect(queries).toEqual([]);
  });

  const pageQuery = `query Page($first: Int, $after: String) {
    publishedMagazines(first: $first, after: $after) {
      edges { node { id slug publishedAt } } pageInfo { hasNextPage endCursor }
    }
  }`;

  it('같은 시각과 마이크로초 경계의 257개 글을 중복·누락 없이 순회하고 초안을 제외한다', async () => {
    const ids: string[] = [];
    let after: string | undefined;
    queries = [];
    for (let pageNumber = 0; pageNumber < 12; pageNumber++) {
      const result = await graphql({
        schema,
        source: pageQuery,
        variableValues: { after },
        contextValue: {},
      });
      expect(result.errors).toBeUndefined();
      const page = result.data!.publishedMagazines as {
        edges: { node: { id: string } }[];
        pageInfo: { hasNextPage: boolean; endCursor: string };
      };
      expect(page.edges.length).toBeLessThanOrEqual(24);
      ids.push(...page.edges.map(edge => edge.node.id));
      if (!page.pageInfo.hasNextPage) break;
      after = page.pageInfo.endCursor;
    }
    const expected = [4, 3, 2, 1, 0].flatMap(remainder =>
      Array.from({ length: 257 }, (_, i) => 257 - i)
        .filter(i => i % 5 === remainder)
        .map(i => `m-${String(i).padStart(4, '0')}`)
    );
    expect(ids).toEqual(expected);
    expect(new Set(ids).size).toBe(257);
    expect(queries).toHaveLength(11);
    expect(queries.every(query => !query.includes('"content"') && !query.includes('"profiles"'))).toBe(true);
    expect(queries.every(query => /limit \$\d+/.test(query))).toBe(true);
  });

  it('본문·저자를 선택하면 페이지 안에서 일괄 조회하고 다른 요청은 최신 값을 읽는다', async () => {
    queries = [];
    const source = `{ publishedMagazines(first: 100) { edges { node { id content author { id name } } } } }`;
    const result = await graphql({ schema, source, contextValue: {} });
    expect(result.errors).toBeUndefined();
    const edges = (
      result.data!.publishedMagazines as {
        edges: {
          node: {
            id: string;
            content: string;
            author: { name: string } | null;
          };
        }[];
      }
    ).edges;
    expect(edges).toHaveLength(100);
    for (const { node } of edges) {
      const index = Number(node.id.slice(2));
      expect(node.content).toBe(`body-${index}`.repeat(1000));
      expect(node.author?.name ?? null).toBe(index % 3 === 0 ? null : index % 3 === 1 ? '작성자 A' : '작성자 B');
    }
    expect(queries).toHaveLength(3);
    expect(queries.filter(query => query.includes('"profiles"'))).toHaveLength(1);
    expect(queries.filter(query => query.includes('"content"'))).toHaveLength(1);
    await client`update profiles set display_name = '새 이름' where user_id = 'user-a'`;
    await client`update magazines set content = '바뀐 본문' where id = ${edges[0].node.id}`;
    const refreshed = await graphql({ schema, source, contextValue: {} });
    expect(refreshed.errors).toBeUndefined();
    const nodes = (refreshed.data!.publishedMagazines as { edges: typeof edges }).edges;
    expect(nodes[0].node.content).toBe('바뀐 본문');
    expect(nodes.some(({ node }) => node.author?.name === '새 이름')).toBe(true);
  });

  it('같은 공개 목록에서 두 글이 소개하는 서비스는 한 ID로 조회한다', async () => {
    await client`insert into products (id,slug,name,summary,logo_url,published_at) values
      ('mag-p-shared','shared','공통 서비스','공통 요약','/shared.svg',now()) on conflict (id) do nothing`;
    await client`insert into magazine_product_references (magazine_id,product_id,position) values
      ('m-0254','mag-p-shared',0), ('m-0249','mag-p-shared',0)`;
    queries = [];
    const result = await graphql({
      schema,
      source: '{ publishedMagazines(first: 2) { edges { node { id featuredProducts { id } } } } }',
      contextValue: {},
    });
    expect(result.errors).toBeUndefined();
    expect(result.data?.publishedMagazines).toEqual({
      edges: [
        { node: { id: 'm-0254', featuredProducts: [{ id: 'mag-p-shared' }] } },
        { node: { id: 'm-0249', featuredProducts: [{ id: 'mag-p-shared' }] } },
      ],
    });
    const productReads = queries.filter(query => query.includes('from "products"'));
    expect(productReads).toHaveLength(1);
    expect(productReads[0]).toMatch(/"products"\."id" in \(\$1\)/);
  });

  it('공개 상품을 소개한 발행 글을 최신순으로 읽고 연결 해제를 반영한다', async () => {
    await client`delete from products where id in ('mag-reverse-a', 'mag-reverse-b', 'mag-reverse-paused')`;
    await client`insert into products (id,slug,name,summary,logo_url,published_at,visibility_paused) values
      ('mag-reverse-a','reverse-a','서비스 A','요약','/a.svg',now(),false),
      ('mag-reverse-b','reverse-b','서비스 B','요약','/b.svg',now(),false),
      ('mag-reverse-paused','reverse-paused','중지 서비스','요약','/paused.svg',now(),true)`;
    await client`insert into magazine_product_references (magazine_id,product_id,position) values
      ('m-0209','mag-reverse-a',0), ('m-0204','mag-reverse-a',0), ('m-0213','mag-reverse-a',0),
      ('m-0261','mag-reverse-a',0), ('m-0224','mag-reverse-b',0), ('m-0224','mag-reverse-paused',1)`;
    await client`update magazines set summary = '추천 이유' where id = 'm-0209'`;

    const query = `query($productId: ID!, $first: Int!, $after: String) {
      publishedMagazines(first: $first, after: $after, featuredProductId: $productId) {
        edges { node { slug title summary } }
        pageInfo { hasNextPage endCursor }
      }
    }`;
    const read = (productId: string, first: number, after?: string) =>
      executeListOperation(query, { productId, first, after }, []);

    const first = await read('mag-reverse-a', 1);
    expect(first.errors).toBeUndefined();
    expect(first.data?.publishedMagazines).toMatchObject({
      edges: [{ node: { slug: 'article-209', title: 'Article 209', summary: '추천 이유' } }],
      pageInfo: { hasNextPage: true },
    });
    const { endCursor } = (first.data?.publishedMagazines as { pageInfo: { endCursor: string } }).pageInfo;

    const next = await read('mag-reverse-a', 2, endCursor);
    expect(next.errors).toBeUndefined();
    expect(next.data?.publishedMagazines).toMatchObject({
      edges: [{ node: { slug: 'article-204' } }, { node: { slug: 'article-213' } }],
      pageInfo: { hasNextPage: false },
    });

    const other = await read('mag-reverse-b', 10);
    expect(other.errors).toBeUndefined();
    expect(other.data?.publishedMagazines).toMatchObject({ edges: [{ node: { slug: 'article-224' } }] });
    expect((await read('mag-reverse-b', 10, endCursor)).errors).toHaveLength(1);

    for (const id of ['mag-reverse-paused', 'mag-reverse-missing']) {
      const unavailable = await read(id, 10);
      expect(unavailable.errors).toBeUndefined();
      expect(unavailable.data?.publishedMagazines).toMatchObject({ edges: [] });
    }

    const featured = await executeListOperation(
      '{ magazineBySlug(slug: "article-209") { featuredProducts { id slug } } }',
      undefined,
      []
    );
    expect(featured.errors).toBeUndefined();
    expect(featured.data?.magazineBySlug).toEqual({ featuredProducts: [{ id: 'mag-reverse-a', slug: 'reverse-a' }] });

    const edited = await graphql({
      schema,
      source: `mutation {
        editMagazine(slug: "article-209", input: {expectedRevision: 0, productIds: []}) {
          magazine { featuredProducts { id } }
        }
      }`,
      contextValue: {
        getRoles: async () => [AuthRole.Admin],
        getUserId: async () => 'fixture-admin',
        getUserIdOrThrow: async () => 'fixture-admin',
      },
    });
    expect(edited.errors).toBeUndefined();
    expect(edited.data?.editMagazine).toEqual({ magazine: { featuredProducts: [] } });

    const refreshed = await read('mag-reverse-a', 10);
    expect(refreshed.errors).toBeUndefined();
    expect(refreshed.data?.publishedMagazines).toMatchObject({
      edges: [{ node: { slug: 'article-204' } }, { node: { slug: 'article-213' } }],
    });
  });

  it('같은 mutation에서 연속 수정한 각 응답은 그 수정의 소개 서비스를 읽는다', async () => {
    await client`insert into products (id,slug,name,summary,logo_url,published_at) values
      ('mag-p-serial','serial','수정 확인 서비스','요약','/serial.svg',now()) on conflict (id) do nothing`;
    const result = await graphql({
      schema,
      source: `mutation {
        set: editMagazine(slug: "article-4", input: {expectedRevision: 0, productIds: ["mag-p-serial"]}) {
          magazine { featuredProducts { id } adminProductReferences { productId } }
        }
        unset: editMagazine(slug: "article-4", input: {expectedRevision: 1, productIds: []}) {
          magazine { featuredProducts { id } adminProductReferences { productId } }
        }
      }`,
      contextValue: {
        getRoles: async () => [AuthRole.Admin],
        getUserId: async () => 'fixture-admin',
        getUserIdOrThrow: async () => 'fixture-admin',
      },
    });
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({
      set: {
        magazine: {
          featuredProducts: [{ id: 'mag-p-serial' }],
          adminProductReferences: [{ productId: 'mag-p-serial' }],
        },
      },
      unset: { magazine: { featuredProducts: [], adminProductReferences: [] } },
    });
  });

  it('소개 서비스 저장과 공개 노출은 글의 편집 revision 및 현재 카탈로그를 따른다', async () => {
    await client`delete from products where id in ('mag-p-a', 'mag-p-b', 'mag-p-hidden')`;
    await client`insert into products (id,slug,name,summary,logo_url,published_at) values
      ('mag-p-a','alpha','첫 서비스','첫 요약','/a.svg',now()),
      ('mag-p-b','beta','둘째 서비스','둘째 요약','/b.svg',now()),
      ('mag-p-hidden','hidden','비공개 원문','비공개 요약','/hidden.svg',null)`;
    const write = `mutation($input: EditMagazineInput!) {
      editMagazine(slug: "article-1", input: $input) {
        magazine { title revision adminProductReferences { productId name isPublished } }
      }
    }`;
    const publicRead = `{
      magazineBySlug(slug: "article-1") { title content featuredProducts { id name slug summary logoUrl } }
    }`;
    const adminRead = `{
      tempMagazineBySlug(slug: "article-1") { title revision adminProductReferences { productId name isPublished } }
    }`;
    const contextValue = (admin: boolean) => ({
      requestId: 'magazine-references',
      getRoles: async () => (admin ? [AuthRole.Admin] : []),
      getUserId: async () => (admin ? 'fixture-admin' : undefined),
      getUserIdOrThrow: async () => 'fixture-admin',
    });
    const run = async (query: string, admin = false, variables?: Record<string, unknown>) => {
      const result = await server.executeOperation({ query, variables }, { contextValue: contextValue(admin) });
      if (result.body.kind !== 'single') throw new Error('Expected one GraphQL result');
      return result.body.singleResult;
    };
    const edit = (input: object, admin = true) => run(write, admin, { input });
    const ids = ['mag-p-b', 'mag-p-hidden', 'mag-p-a'];
    const initial = await run(publicRead);
    expect(initial.errors).toBeUndefined();
    expect(initial.data?.magazineBySlug).toMatchObject({ title: 'Article 1', featuredProducts: [] });
    expect((await edit({ expectedRevision: 0, productIds: ids }, false)).errors).toHaveLength(1);

    const saved = await edit({ expectedRevision: 0, productIds: ids });
    expect(saved.errors).toBeUndefined();
    expect(saved.data).toEqual({
      editMagazine: {
        magazine: {
          title: 'Article 1',
          revision: 1,
          adminProductReferences: [
            { productId: 'mag-p-b', name: '둘째 서비스', isPublished: true },
            { productId: 'mag-p-hidden', name: '비공개 원문', isPublished: false },
            { productId: 'mag-p-a', name: '첫 서비스', isPublished: true },
          ],
        },
      },
    });
    const denied = await run('{ magazineBySlug(slug: "article-1") { id adminProductReferences { name } } }');
    expect(denied.errors).toHaveLength(1);
    expect(denied.data?.magazineBySlug).toEqual({ id: 'm-0001', adminProductReferences: null });
    const current = await run(publicRead);
    expect(current.errors).toBeUndefined();
    expect(current.data?.magazineBySlug).toMatchObject({
      featuredProducts: [
        { id: 'mag-p-b', name: '둘째 서비스', slug: 'beta', summary: '둘째 요약', logoUrl: '/b.svg' },
        { id: 'mag-p-a', name: '첫 서비스', slug: 'alpha', summary: '첫 요약', logoUrl: '/a.svg' },
      ],
    });

    const invalidUpdates = [
      {
        input: { expectedRevision: 1, title: '부분 저장 금지', productIds: ['mag-p-a', 'gone'] },
        code: 'magazine/product-reference-unavailable',
      },
      { input: { expectedRevision: 1, productIds: ['mag-p-a', 'mag-p-a'] }, code: 'magazine/invalid-args' },
      { input: { expectedRevision: 0, productIds: [] }, code: 'magazine/revision-conflict' },
    ];
    for (const { input, code } of invalidUpdates) {
      expect((await edit(input)).errors?.[0].extensions?.code).toBe(code);
    }
    const reorderedIds = ['mag-p-a', 'mag-p-b', 'mag-p-hidden'];
    await client`alter table magazine_product_references add constraint fixture_replace_failure
      check (product_id <> 'mag-p-b') not valid`;
    try {
      const rejected = await edit({ expectedRevision: 1, title: '부분 저장 금지', productIds: reorderedIds });
      expect(rejected.errors?.[0].extensions?.code).toBe('INTERNAL_SERVER_ERROR');
    } finally {
      await client`alter table magazine_product_references drop constraint fixture_replace_failure`;
    }
    const reopened = await run(adminRead, true);
    expect(reopened.errors).toBeUndefined();
    expect(reopened.data?.tempMagazineBySlug).toMatchObject({
      title: 'Article 1',
      revision: 1,
      adminProductReferences: ids.map(productId => ({ productId })),
    });

    const reordered = await edit({ expectedRevision: 1, productIds: reorderedIds });
    expect(reordered.errors).toBeUndefined();
    expect(reordered.data?.editMagazine).toMatchObject({
      magazine: { revision: 2, adminProductReferences: reorderedIds.map(productId => ({ productId })) },
    });
    expect((await run(publicRead)).data?.magazineBySlug).toMatchObject({
      featuredProducts: [{ id: 'mag-p-a' }, { id: 'mag-p-b' }],
    });

    const referenceVisibility = async () => {
      const { data } = await run(adminRead, true);
      const magazine = data?.tempMagazineBySlug as {
        adminProductReferences: { productId: string; isPublished: boolean }[];
      };
      return magazine.adminProductReferences.find(reference => reference.productId === 'mag-p-b')?.isPublished;
    };
    await client`update products set visibility_paused = true where id = 'mag-p-b'`;
    expect((await run(publicRead)).data?.magazineBySlug).toMatchObject({ featuredProducts: [{ id: 'mag-p-a' }] });
    expect(await referenceVisibility()).toBe(false);
    await client`update products set visibility_paused = false where id = 'mag-p-b'`;
    expect(await referenceVisibility()).toBe(true);

    await client`update products set name = '서비스 이름 변경', slug = 'new-beta', summary = '새 요약' where id = 'mag-p-b'`;
    await client`delete from products where id = 'mag-p-a'`;
    const refreshed = await run(publicRead);
    expect(refreshed.errors).toBeUndefined();
    expect(refreshed.data?.magazineBySlug).toMatchObject({
      featuredProducts: [{ id: 'mag-p-b', name: '서비스 이름 변경', slug: 'new-beta', summary: '새 요약' }],
    });
    const unavailable = await run(adminRead, true);
    expect(unavailable.errors).toBeUndefined();
    expect(unavailable.data?.tempMagazineBySlug).toMatchObject({
      adminProductReferences: [
        { productId: 'mag-p-a', name: null, isPublished: false },
        { productId: 'mag-p-b', name: '서비스 이름 변경', isPublished: true },
        { productId: 'mag-p-hidden', name: '비공개 원문', isPublished: false },
      ],
    });

    const legacy = await edit({ expectedRevision: 2, title: '본문과 서비스 목록 유지' });
    expect(legacy.errors).toBeUndefined();
    expect((await run(publicRead)).data?.magazineBySlug).toMatchObject({
      featuredProducts: [{ id: 'mag-p-b' }],
    });
    const unlinked = await edit({ expectedRevision: 3, productIds: [] });
    expect(unlinked.errors).toBeUndefined();
    expect((await run(publicRead)).data?.magazineBySlug).toMatchObject({
      title: '본문과 서비스 목록 유지',
      content: 'body-1'.repeat(1000),
      featuredProducts: [],
    });
    expect(await client`select id from products where id in ('mag-p-b', 'mag-p-hidden') order by id`).toEqual([
      { id: 'mag-p-b' },
      { id: 'mag-p-hidden' },
    ]);
  });

  it('소개 서비스 SQL 조회가 실패해도 공개 본문과 관리자 편집 결과를 유지한다', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    failProductReferences = true;
    try {
      const response = await server.executeOperation(
        { query: '{ magazineBySlug(slug: "article-3") { content featuredProducts { id } } }' },
        { contextValue: {} }
      );
      if (response.body.kind !== 'single') throw new Error('Expected one GraphQL result');
      expect(response.body.singleResult.errors).toBeUndefined();
      expect(response.body.singleResult.data).toEqual({
        magazineBySlug: { content: 'body-3'.repeat(1000), featuredProducts: [] },
      });
      const adminContext = { contextValue: { getRoles: async () => [AuthRole.Admin] } };
      const read = await server.executeOperation(
        {
          query: '{ tempMagazineBySlug(slug: "article-3") { revision content adminProductReferences { productId } } }',
        },
        adminContext
      );
      if (read.body.kind !== 'single') throw new Error('Expected one GraphQL result');
      expect(read.body.singleResult.errors).toBeUndefined();
      expect(read.body.singleResult.data).toEqual({
        tempMagazineBySlug: { revision: 0, content: 'body-3'.repeat(1000), adminProductReferences: null },
      });
      const edited = await server.executeOperation(
        {
          query: `mutation {
            editMagazine(slug: "article-3", input: { expectedRevision: 0, title: "Updated article" }) {
              magazine { title revision adminProductReferences { productId } }
            }
          }`,
        },
        adminContext
      );
      if (edited.body.kind !== 'single') throw new Error('Expected one GraphQL result');
      expect(edited.body.singleResult.errors).toBeUndefined();
      expect(edited.body.singleResult.data).toEqual({
        editMagazine: { magazine: { title: 'Updated article', revision: 1, adminProductReferences: null } },
      });
      expect(log.mock.calls).toEqual([
        ['Magazine featured products lookup failed', 'm-0003'],
        ['Admin magazine product references lookup failed', 'm-0003'],
        ['Admin magazine product references lookup failed', 'm-0003'],
      ]);
    } finally {
      failProductReferences = false;
      log.mockRestore();
    }
  });

  it('다른 관리자가 발행한 뒤 이전 초안 저장은 공개 본문을 바꾸지 않는다', async () => {
    const slug = 'publication-conflict';
    await client`insert into magazines (id, slug, title, content, background_image_url, author_id)
      values ('mag-pub-conflict', ${slug}, '공개할 글', '검토한 본문', '', 'user-a')`;
    const admin = { contextValue: { getRoles: async () => [AuthRole.Admin] } };
    try {
      const publish = await server.executeOperation(
        {
          query: `mutation Publish($slug: String!) {
            publishMagazine(input: {slug: $slug, expectedRevision: 0}) { magazine { revision publishedAt } }
          }`,
          variables: { slug },
        },
        admin
      );
      if (publish.body.kind !== 'single') throw new Error('Expected one GraphQL result');
      expect(publish.body.singleResult.errors).toBeUndefined();

      const edit = await server.executeOperation(
        {
          query: `mutation Edit($slug: String!) {
            editMagazine(slug: $slug, input: {expectedRevision: 0, content: "이전 탭의 초안"}) { magazine { content } }
          }`,
          variables: { slug },
        },
        admin
      );
      if (edit.body.kind !== 'single') throw new Error('Expected one GraphQL result');
      expect(edit.body.singleResult.errors?.[0].extensions?.code).toBe('magazine/revision-conflict');

      const read = await graphql({
        schema,
        source: 'query Read($slug: String!) { magazineBySlug(slug: $slug) { content } }',
        variableValues: { slug },
        contextValue: {},
      });
      expect(read.errors).toBeUndefined();
      expect(read.data).toEqual({ magazineBySlug: { content: '검토한 본문' } });
    } finally {
      await client`delete from magazines where slug = ${slug}`;
    }
  });

  it('RSS 공개 쿼리는 초안을 제외하고 발행 후에는 편집해도 같은 ID와 최초 발행일을 반환한다', async () => {
    const id = 'mag-rss-fixture';
    const slug = 'rss-fixture';
    await client`insert into magazines (id, slug, title, content, background_image_url, author_id)
      values (${id}, ${slug}, '공개할 글', '원래 본문', '', 'user-a')`;
    const readFeed = async () => {
      const result = await executeListOperation(PublishedMagazinesForRssDocument, { first: 24 }, []);
      expect(result.errors).toBeUndefined();
      const { publishedMagazines } = result.data as PublishedMagazinesForRssQuery;
      expect(publishedMagazines.edges).toHaveLength(24);
      return publishedMagazines.edges.map(({ node }) => node);
    };
    try {
      expect((await readFeed()).map(node => node.id)).not.toContain(id);
      const publish = await executeListOperation(
        `mutation Publish($slug: String!) {
          publishMagazine(input: { slug: $slug, expectedRevision: 0 }) { magazine { revision publishedAt } }
        }`,
        { slug }
      );
      expect(publish.errors).toBeUndefined();
      const [published] = await readFeed();
      expect(published).toMatchObject({ id, slug, title: '공개할 글', publishedAt: expect.any(String) });

      const edit = await executeListOperation(
        `mutation Edit($slug: String!) {
          editMagazine(slug: $slug, input: { expectedRevision: 1, title: "편집한 제목", content: "바꾼 본문" }) {
            magazine { revision }
          }
        }`,
        { slug }
      );
      expect(edit.errors).toBeUndefined();
      const [edited] = await readFeed();
      expect(edited).toMatchObject({ id, slug, title: '편집한 제목', publishedAt: published.publishedAt });
    } finally {
      await client`delete from magazines where id = ${id}`;
    }
  });

  it('매거진 저장 한도 초과를 PostgreSQL 쓰기 전에 공개 입력 오류로 반환한다', async () => {
    const admin = { contextValue: { getRoles: async () => [AuthRole.Admin], getUserIdOrThrow: async () => 'user-a' } };
    const operations = [
      {
        query: 'mutation($input: CreateMagazineInput!) { createMagazine(input: $input) { magazine { id } } }',
        variables: { input: { title: '한'.repeat(151), backgroundImageUrl: '' } },
      },
      {
        query:
          'mutation($input: EditMagazineInput!) { editMagazine(slug: "article-1", input: $input) { magazine { id } } }',
        variables: { input: { expectedRevision: 0, summary: '🙂'.repeat(256) } },
      },
    ];
    for (const operation of operations) {
      queries = [];
      const response = await server.executeOperation(operation, admin);
      if (response.body.kind !== 'single') throw new Error('Expected one GraphQL result');
      expect(response.body.singleResult.errors?.[0].extensions?.code).toBe('magazine/invalid-args');
      expect(queries.filter(query => /^\s*(insert|update|delete)\b/i.test(query))).toEqual([]);
    }
  });

  it('공개 연재 순서와 같은 작성자의 다른 글을 발행 상태와 ID로 결정한다', async () => {
    await client`insert into profiles (id, user_id, display_name) values
      ('reading-profile', 'reading-writer', '동명 작성자'),
      ('reading-namesake', 'reading-other', '동명 작성자')`;
    await client`insert into magazines
      (id, slug, title, author_id, background_image_url, series_name, series_position, published_at) values
      ('reading-middle','reading-middle','Middle','reading-writer','',null,null,'2026-01-01'),
      ('reading-first','reading-first','First','reading-writer','','Series',10,'2026-01-05'),
      ('reading-draft','reading-draft','Draft','reading-writer','','Series',20,null),
      ('reading-next','reading-next','Next','reading-writer','','Series',40,'2026-01-03'),
      ('reading-third','reading-third','Third','reading-writer','',null,null,'2026-01-02'),
      ('reading-fourth','reading-fourth','Fourth','reading-writer','',null,null,'2026-01-01'),
      ('reading-other','reading-other','Namesake','reading-other','',null,null,'2026-01-06')`;

    const editSeries = (revision: number, series: { name: string; position: number } | null, roles?: AuthRole[]) =>
      executeListOperation(
        `mutation($input: EditMagazineInput!) {
          editMagazine(slug: "reading-middle", input: $input) { magazine { revision seriesSettings { name position } } }
        }`,
        { input: { expectedRevision: revision, series } },
        roles
      );

    const invalid = await editSeries(0, { name: 'Series', position: 0 });
    expect(invalid.errors?.[0].extensions?.code).toBe('magazine/invalid-args');
    const denied = await editSeries(0, { name: 'Series', position: 30 }, []);
    expect(denied.errors).toHaveLength(1);
    const edited = await editSeries(0, { name: ' Series ', position: 30 });
    expect(edited.errors).toBeUndefined();
    expect(edited.data?.editMagazine).toEqual({
      magazine: { revision: 1, seriesSettings: { name: 'Series', position: 30 } },
    });

    const ordinaryEdit = await executeListOperation(`
      mutation {
        editMagazine(slug: "reading-middle", input: {expectedRevision: 1, summary: "An ordinary edit"}) {
          magazine { revision seriesSettings { name position } }
        }
      }
    `);
    expect(ordinaryEdit.errors).toBeUndefined();
    expect(ordinaryEdit.data?.editMagazine).toEqual({
      magazine: { revision: 2, seriesSettings: { name: 'Series', position: 30 } },
    });

    const privateField = await executeListOperation(
      '{ magazineBySlug(slug: "reading-middle") { title seriesSettings { name } } }',
      undefined,
      []
    );
    expect(privateField.errors?.[0].extensions?.code).toBe('UNAUTHORIZED');
    expect(privateField.data?.magazineBySlug).toEqual({ title: 'Middle', seriesSettings: null });

    const read = (slug: string) =>
      executeListOperation(
        `query($slug: String!) {
      magazineReading(slug: $slug) {
        authorId hasMoreArticles otherArticles { slug }
        series { name position total first { slug } previous { slug } next { slug } }
      }
    }`,
        { slug },
        []
      );
    const middle = await read('reading-middle');
    expect(middle.errors).toBeUndefined();
    expect(middle.data?.magazineReading).toEqual({
      authorId: 'reading-writer',
      hasMoreArticles: true,
      otherArticles: [{ slug: 'reading-first' }, { slug: 'reading-next' }, { slug: 'reading-third' }],
      series: {
        name: 'Series',
        position: 2,
        total: 3,
        first: { slug: 'reading-first' },
        previous: { slug: 'reading-first' },
        next: { slug: 'reading-next' },
      },
    });
    expect((await read('reading-draft')).data?.magazineReading).toBeNull();
    expect((await read('reading-other')).data?.magazineReading).toMatchObject({
      hasMoreArticles: false,
      otherArticles: [],
      series: null,
    });

    const query = `query($author: ID!, $after: String) {
      publishedMagazines(authorId: $author, after: $after, first: 3) {
        edges { node { slug } } pageInfo { hasNextPage endCursor }
      }
    }`;
    const first = await executeListOperation(query, { author: 'reading-writer' }, []);
    expect(first.errors).toBeUndefined();
    expect(first.data?.publishedMagazines).toMatchObject({
      edges: ['reading-first', 'reading-next', 'reading-third'].map(slug => ({ node: { slug } })),
      pageInfo: { hasNextPage: true },
    });
    const after = (first.data?.publishedMagazines as { pageInfo: { endCursor: string } }).pageInfo.endCursor;
    const remaining = await executeListOperation(query, { author: 'reading-writer', after }, []);
    expect(remaining.errors).toBeUndefined();
    expect(remaining.data?.publishedMagazines).toMatchObject({
      edges: ['reading-middle', 'reading-fourth'].map(slug => ({ node: { slug } })),
      pageInfo: { hasNextPage: false },
    });
    expect(
      (await executeListOperation(query, { author: 'reading-other', after }, [])).errors?.[0].extensions?.code
    ).toBe('pagination/invalid-cursor');

    await client`update magazines set published_at = null where id = 'reading-first'`;
    expect((await read('reading-middle')).data?.magazineReading).toMatchObject({
      hasMoreArticles: false,
      series: {
        position: 1,
        total: 2,
        first: { slug: 'reading-middle' },
        previous: null,
        next: { slug: 'reading-next' },
      },
    });
    expect((await editSeries(2, null)).data?.editMagazine).toEqual({
      magazine: { revision: 3, seriesSettings: { name: null, position: null } },
    });
    expect((await read('reading-middle')).data?.magazineReading).toMatchObject({ series: null });
  });

  it.each([0, 101, -1, 1.5])('first=%s를 SQL 없이 거절한다', async first => {
    queries = [];
    const result = await graphql({
      schema,
      source: pageQuery,
      variableValues: { first },
      contextValue: {},
    });
    expect(result.errors?.length).toBeGreaterThan(0);
    expect(queries).toHaveLength(0);
  });

  it('변조된 커서를 SQL 없이 거절한다', async () => {
    queries = [];
    const result = await graphql({
      schema,
      source: pageQuery,
      variableValues: { after: 'untrusted' },
      contextValue: {},
    });
    expect(result.errors?.length).toBeGreaterThan(0);
    expect(queries).toHaveLength(0);
  });
  it('명시한 원문별로 다른 발행 글만 연결하고 정정과 삭제를 양쪽에 반영한다', async () => {
    queries = [];
    const url = 'https://guides.example/report?v=1';
    await client`insert into magazines(id,slug,title,author_id,background_image_url,content,published_at)
      select slug,slug,slug,'writer-' || slug,'','[본문](' || ${url}::text || ')',case when slug <> 'unlisted' then now() end
      from unnest(array['alpha','beta','other','ordinary','companion','unlisted']) as slug`;
    const edit = (slug: string, expectedRevision: number, urls: string[], roles = [AuthRole.Admin]) =>
      executeListOperation(
        'mutation($slug:String!,$input:EditMagazineInput!){editMagazine(slug:$slug,input:$input){magazine{revision}}}',
        {
          slug,
          input: {
            expectedRevision,
            citations: urls.map(url => ({ title: slug === 'beta' ? '연구 자료' : ' 보고서 ', url })),
          },
        },
        roles
      );
    const read = async (slug: string) => {
      const result = await executeListOperation(
        'query($slug:String!){magazineBySlug(slug:$slug){citations{title url relatedArticles{slug title}}}}',
        { slug },
        []
      );
      expect(result.errors).toBeUndefined();
      return result.data?.magazineBySlug;
    };
    expect(await read('alpha')).toEqual({ citations: [] });
    expect((await edit('alpha', 0, [url], [])).errors).toBeTruthy();
    for (const invalid of [['javascript:alert(1)'], ['https://user@example.org'], [url, url]]) {
      expect((await edit('alpha', 0, invalid)).errors).toBeTruthy();
    }
    for (const slug of ['alpha', 'beta', 'unlisted']) expect((await edit(slug, 0, [url])).errors).toBeUndefined();
    const revised = url + '0';
    const guide = url.replace('report', 'guide');
    expect((await edit('other', 0, [revised, guide])).errors).toBeUndefined();
    expect((await edit('companion', 0, [guide])).errors).toBeUndefined();
    const cited = (title: string, ...slugs: string[]) => ({
      citations: [{ title, url, relatedArticles: slugs.map(slug => ({ slug, title: slug })) }],
    });
    expect(await read('alpha')).toEqual(cited('보고서', 'beta'));
    expect(await read('beta')).toEqual(cited('연구 자료', 'alpha'));
    expect((await edit('beta', 0, [])).errors).toBeTruthy();
    expect(await read('alpha')).toEqual(cited('보고서', 'beta'));
    expect((await edit('beta', 1, [revised])).errors).toBeUndefined();
    expect(await read('alpha')).toEqual(cited('보고서'));
    expect(await read('beta')).toEqual({
      citations: [{ title: '연구 자료', url: revised, relatedArticles: [{ slug: 'other', title: 'other' }] }],
    });
    expect(await read('other')).toEqual({
      citations: [
        { title: '보고서', url: revised, relatedArticles: [{ slug: 'beta', title: 'beta' }] },
        { title: '보고서', url: guide, relatedArticles: [{ slug: 'companion', title: 'companion' }] },
      ],
    });
    expect(await read('companion')).toEqual({
      citations: [{ title: '보고서', url: guide, relatedArticles: [{ slug: 'other', title: 'other' }] }],
    });
    expect((await edit('other', 1, [])).errors).toBeUndefined();
    expect(await read('companion')).toEqual({ citations: [{ title: '보고서', url: guide, relatedArticles: [] }] });
    expect(await read('other')).toEqual({ citations: [] });
    expect(await read('beta')).toEqual({ citations: [{ title: '연구 자료', url: revised, relatedArticles: [] }] });
  });
  it('배경지식 연결을 글과 함께 저장하고 공개 글만 순서대로 반환한다', async () => {
    queries = [];
    await client`insert into magazines(id,slug,title,author_id,background_image_url,series_name,series_position,published_at) values
('source','deep','Deep','writer','',null,null,now()),
('one','first','Basics','writer','','Design',1,now()),
('two','second','Terms','writer','','Research',1,now()),
('private','draft-only','Draft','writer','',null,null,null)`;
    const read = async () =>
      (
        await executeListOperation(
          '{ magazineBySlug(slug:"deep"){revision prerequisites{concept slug title}} }',
          {},
          []
        )
      ).data?.magazineBySlug;
    const edit = (
      expectedRevision: number,
      prerequisites: { concept: string; slug: string; articleId?: string }[],
      roles = [AuthRole.Admin]
    ) =>
      executeListOperation(
        'mutation($input:EditMagazineInput!){editMagazine(slug:"deep",input:$input){magazine{revision}}}',
        { input: { expectedRevision, prerequisites } },
        roles
      );
    const links = [
      { concept: '조사', slug: 'second' },
      { concept: '설계', slug: 'first' },
    ];
    expect(await read()).toEqual({ revision: 0, prerequisites: [] });
    expect((await edit(0, links, [])).errors).toHaveLength(1);
    expect((await edit(0, links)).errors).toBeUndefined();
    for (const slug of ['deep', 'draft-only', 'missing']) {
      expect((await edit(1, [{ concept: '공개 불가', slug }])).errors?.[0].extensions?.code).toBe(
        'magazine/invalid-args'
      );
    }
    expect((await edit(0, [])).errors?.[0].extensions?.code).toBe('magazine/revision-conflict');
    expect(await read()).toEqual({
      revision: 1,
      prerequisites: [
        { concept: '조사', slug: 'second', title: 'Terms' },
        { concept: '설계', slug: 'first', title: 'Basics' },
      ],
    });
    await client`update magazines set published_at=null where id='two'`;
    expect(await read()).toEqual({ revision: 1, prerequisites: [{ concept: '설계', slug: 'first', title: 'Basics' }] });
    expect((await edit(1, [])).errors).toBeUndefined();
    expect(await read()).toEqual({ revision: 2, prerequisites: [] });
    const sequence = await executeListOperation(`mutation {
add:editMagazine(slug:"deep",input:{expectedRevision:2,prerequisites:[{concept:"설계",slug:"first"}]}){magazine{prerequisites{slug}}}
remove:editMagazine(slug:"deep",input:{expectedRevision:3,prerequisites:[]}){magazine{prerequisites{slug}}}
}`);
    expect(sequence.errors).toBeUndefined();
    expect(sequence.data).toEqual({
      add: { magazine: { prerequisites: [{ slug: 'first' }] } },
      remove: { magazine: { prerequisites: [] } },
    });
    const slug = 'a'.repeat(149) + '🙂';
    await client`update magazines set slug=${slug} where id='one'`;
    expect((await edit(4, [{ concept: '설계', slug }])).errors).toBeUndefined();
    expect(await read()).toEqual({ revision: 5, prerequisites: [{ concept: '설계', slug, title: 'Basics' }] });
    await client`update magazines set slug='moved' where id='one'`;
    await client`update magazines set slug=${slug},published_at=now() where id='two'`;
    expect((await edit(5, [{ concept: '설계', articleId: 'one', slug }])).errors?.[0].extensions?.code).toBe(
      'magazine/invalid-args'
    );
    expect(await read()).toEqual({ revision: 5, prerequisites: [{ concept: '설계', slug: 'moved', title: 'Basics' }] });
    const both = await Promise.all([
      edit(5, [{ concept: '설계', articleId: 'one', slug: 'moved' }]),
      executeListOperation(
        `mutation { editMagazine(slug:"moved",input:{expectedRevision:0,prerequisites:[{concept:"응용",slug:"deep"}]}){magazine{prerequisites{articleId}}} }`
      ),
    ]);
    expect(both.map(result => result.errors)).toEqual([undefined, undefined]);
    expect(both[1].data).toEqual({ editMagazine: { magazine: { prerequisites: [{ articleId: 'source' }] } } });
  });
  it.each([
    [{ first: 101 }, 'magazine/invalid-args'],
    [{ after: 'untrusted' }, 'pagination/invalid-cursor'],
  ])('운영 Apollo 오류 포맷에서도 잘못된 페이지 입력 %j를 공개 오류 코드 %s로 거절한다', async (variables, code) => {
    queries = [];
    const response = await server.executeOperation({ query: pageQuery, variables }, { contextValue: {} });
    if (response.body.kind !== 'single') throw new Error('Expected one GraphQL result');
    expect(response.body.singleResult.errors?.[0].extensions?.code).toBe(code);
    expect(queries).toHaveLength(0);
  });
  it('발행 후 명시한 변경만 최신 한 건으로 노출하고 충돌과 일반 수정은 변경일을 보존한다', async ({
    onTestFinished,
  }) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    vi.setSystemTime(new Date('2026-10-11T15:10:00Z'));
    queries = [];
    await client`insert into magazines (id,slug,title,content,author_id,background_image_url)
      values ('notice','notice','Original','original','user-a','')`;
    const edit = (expectedRevision: number, content?: string, changeReason?: string) =>
      executeListOperation(
        `mutation($input: EditMagazineInput!) {
        editMagazine(slug:"notice", input:$input) { magazine { revision } }
      }`,
        { input: { expectedRevision, content, changeReason } }
      );
    const read = () =>
      executeListOperation(
        `{
      magazineBySlug(slug:"notice"){ content publishedAt changeReason changedAt }
      publishedMagazines(changedOnly:true){ edges { node { slug publishedAt changeReason changedAt } } }
    }`,
        {},
        []
      );
    expect((await edit(0, 'draft', 'premature')).errors).toBeDefined();
    const publication = await executeListOperation(`mutation {
      publishMagazine(input:{slug:"notice",expectedRevision:0}){magazine{publishedAt}}
    }`);
    expect(publication.errors).toBeUndefined();
    const { publishedAt } = (publication.data?.publishMagazine as { magazine: { publishedAt: string } }).magazine;
    expect((await edit(1, 'typo')).errors).toBeUndefined();
    const initial = await read();
    expect(initial.errors).toBeUndefined();
    expect(initial.data?.publishedMagazines).toEqual({ edges: [] });
    const denied = await executeListOperation(
      `mutation {
      editMagazine(slug:"notice",input:{expectedRevision:2,content:"unauthorized",changeReason:"anonymous"}){ magazine {revision} }
    }`,
      {},
      []
    );
    expect(denied.errors).toBeDefined();
    vi.setSystemTime(new Date('2026-10-11T15:15:00Z'));
    expect((await edit(2, 'free', 'first')).errors).toBeUndefined();
    expect((await read()).data?.magazineBySlug).toMatchObject({
      changeReason: 'first',
      changedAt: '2026-10-11T15:15:00.000Z',
    });
    const changedAt = '2026-10-11T15:20:00.000Z';
    vi.setSystemTime(new Date(changedAt));
    expect((await edit(3, 'paid', '  plan changed  ')).errors).toBeUndefined();
    const changed = await read();
    expect(publishedAt).toBe('2026-10-11T15:10:00.000Z');
    vi.setSystemTime(new Date('2026-10-12T10:00:00Z'));
    const notice = { publishedAt, changedAt, changeReason: 'plan changed' };
    expect(changed.data?.publishedMagazines).toEqual({ edges: [{ node: { slug: 'notice', ...notice } }] });
    expect((await edit(3, 'stale', 'conflict')).errors?.[0]?.extensions?.code).toBe('magazine/revision-conflict');
    expect((await edit(4, 'bad', 'one\ntwo')).errors).toBeDefined();
    expect((await edit(4, 'paid.')).errors).toBeUndefined();
    const final = await read();
    expect(final.data?.magazineBySlug).toEqual({ ...notice, content: 'paid.' });
    expect(final.data?.publishedMagazines).toEqual(changed.data?.publishedMagazines);
    expect((await edit(5, undefined, 'reason only')).errors).toBeUndefined();
    const reasonOnly = { publishedAt, changedAt: '2026-10-12T10:00:00.000Z', changeReason: 'reason only' };
    const announced = await read();
    expect(announced.data?.magazineBySlug).toEqual({ ...reasonOnly, content: 'paid.' });
    expect(announced.data?.publishedMagazines).toEqual({ edges: [{ node: { slug: 'notice', ...reasonOnly } }] });
  });
  it('실사용 필터를 페이지 제한 전에 적용하고 공개 상세에서 기록을 그대로 보여 준다', async () => {
    await client`insert into magazines (id,slug,title,author_id,background_image_url,published_at)
      values ('usage-new','usage-new','실사용 A','usage-author','','2099-01-04'),
             ('usage-general','usage-general','일반','usage-author','','2099-01-03'),
             ('usage-old','usage-old','실사용 B','usage-author','','2099-01-02'),
             ('usage-draft','usage-draft','실사용 초안','usage-author','',null)`;
    const usageRecord = {
      work: '외부 게스트 10명과 협업',
      plan: 'Pro',
      environment: '웹',
      scope: '문서 공유\n권한 회수는 확인하지 않음',
    };
    const edit = (slug: string, input: { expectedRevision: number; usageRecord?: object | null; summary?: string }) =>
      executeListOperation(
        `mutation($slug:String!,$input:EditMagazineInput!){editMagazine(slug:$slug,input:$input){ magazine{revision} }}`,
        { slug, input },
        [AuthRole.Admin]
      );
    for (const slug of ['usage-new', 'usage-old', 'usage-draft'])
      expect((await edit(slug, { expectedRevision: 0, usageRecord })).data?.editMagazine).toEqual({
        magazine: { revision: 1 },
      });
    expect(
      (await edit('usage-general', { expectedRevision: 0, usageRecord: { ...usageRecord, plan: ' ' } })).errors?.[0]
        ?.extensions?.code
    ).toBe('magazine/invalid-args');
    expect((await edit('usage-new', { expectedRevision: 0, usageRecord: null })).errors?.[0]?.extensions?.code).toBe(
      'magazine/revision-conflict'
    );
    expect((await edit('usage-new', { expectedRevision: 1, summary: '별도 수정' })).errors).toBeUndefined();
    await expect(
      client`update magazines set usage_record = '{"work":"incomplete"}' where id = 'usage-general'`
    ).rejects.toMatchObject({ constraint_name: 'magazines_usage_record_valid' });
    const selection = 'usageRecord { work plan environment scope }';
    const page = (usageOnly: boolean, after?: string, first = 1) =>
      executeListOperation(
        `query($usageOnly:Boolean,$after:String,$first:Int!){
        publishedMagazines(authorId:"usage-author",usageOnly:$usageOnly,first:$first,after:$after){edges{node{slug ${selection}}} pageInfo{endCursor hasNextPage}}
      }`,
        { usageOnly, after, first },
        []
      );
    expect((await page(false, undefined, 4)).data?.publishedMagazines).toMatchObject({
      edges: [
        { node: { slug: 'usage-new', usageRecord } },
        { node: { slug: 'usage-general', usageRecord: null } },
        { node: { slug: 'usage-old', usageRecord } },
      ],
    });
    const filtered = (await page(true)).data?.publishedMagazines as {
      edges: unknown[];
      pageInfo: { endCursor: string; hasNextPage: boolean };
    };
    expect(filtered.edges).toEqual([{ node: { slug: 'usage-new', usageRecord } }]);
    expect(filtered.pageInfo.hasNextPage).toBe(true);
    expect((await page(true, filtered.pageInfo.endCursor)).data?.publishedMagazines).toMatchObject({
      edges: [{ node: { slug: 'usage-old', usageRecord } }],
      pageInfo: { hasNextPage: false },
    });
    expect((await page(false, filtered.pageInfo.endCursor)).errors?.[0]?.extensions?.code).toBe(
      'pagination/invalid-cursor'
    );
    const read = () =>
      executeListOperation(
        `{ magazineBySlug(slug:"usage-new"){${selection}} draft:magazineBySlug(slug:"usage-draft"){${selection}} }`,
        {},
        []
      );
    expect((await read()).data).toEqual({ magazineBySlug: { usageRecord }, draft: null });
    expect((await edit('usage-new', { expectedRevision: 2, usageRecord: null })).errors).toBeUndefined();
    expect((await read()).data?.magazineBySlug).toEqual({ usageRecord: null });
    await client`delete from magazines where author_id = 'usage-author'`;
  });

  it('부분 저장의 PostgreSQL 오류와 원인에서 요청에 없던 원고와 실사용 기록을 보내지 않는다', async () => {
    queries = [];
    const content = '<p>비공개-저장-본문</p>';
    const usageRecord = { work: '비공개-저장-작업', plan: '비공개-저장-플랜', environment: '웹', scope: '문서만' };
    await client`insert into magazines (id,slug,title,author_id,background_image_url,content,usage_record)
      values ('edit-diagnostics','edit-diagnostics','리뷰','user-a','',${content},${JSON.stringify(usageRecord)}::jsonb)`;
    await client`alter table magazines add constraint fixture_reject_magazine_edit
      check (id <> 'edit-diagnostics' or summary is distinct from 'reject partial edit')`;
    const events: Sentry.Event[] = [];
    Sentry.init({
      ...sentryRequestRedaction,
      dsn: 'https://synthetic@telemetry.invalid/1',
      defaultIntegrations: false,
      integrations: [Sentry.linkedErrorsIntegration(), Sentry.extraErrorDataIntegration({ depth: 5 })],
      skipOpenTelemetrySetup: true,
      sendClientReports: false,
      transport: () => ({
        send: async envelope => {
          for (const [header, payload] of envelope[1])
            if (header.type === 'event') events.push(payload as Sentry.Event);
          return {};
        },
        flush: async () => true,
      }),
    });
    const instrumented = new ApolloServer({
      schema,
      plugins: [createGraphQLDiagnostics()],
      formatError: (formatted, error) => formatServerError(formatted, error, false),
    });
    const edit = async (summary: string, expectedRevision = 0) => {
      const result = await instrumented.executeOperation(
        {
          query: `mutation SaveDraft($input:EditMagazineInput!){editMagazine(slug:"edit-diagnostics",input:$input){
            magazine { revision summary }
          }}`,
          variables: { input: { expectedRevision, summary } },
        },
        { contextValue: { getRoles: async () => [AuthRole.Admin] } }
      );
      if (result.body.kind !== 'single') throw new Error('Expected one GraphQL result');
      return result.body.singleResult;
    };
    try {
      expect((await edit('reject partial edit')).errors?.[0]).toMatchObject({
        path: ['editMagazine'],
        extensions: { code: 'INTERNAL_SERVER_ERROR' },
      });
      await Sentry.flush(2000);
      expect(events).toHaveLength(1);
      expect(events[0].extra?.query).toContain('SaveDraft');
      const diagnostics = JSON.stringify(events);
      for (const value of [
        content,
        usageRecord.work,
        usageRecord.plan,
        'Failed query:',
        'params:',
        'Failing row contains',
      ]) {
        expect(diagnostics).not.toContain(value);
      }
      expect(await edit('retry with valid summary')).toMatchObject({
        data: { editMagazine: { magazine: { revision: 1, summary: 'retry with valid summary' } } },
      });
      expect((await edit('older revision')).errors?.[0]?.extensions?.code).toBe('magazine/revision-conflict');
      expect(await client`select content, usage_record from magazines where id = 'edit-diagnostics'`).toEqual([
        { content, usage_record: usageRecord },
      ]);
    } finally {
      await instrumented.stop();
      await Sentry.close(2000);
      await client`alter table magazines drop constraint fixture_reject_magazine_edit`;
      await client`delete from magazines where id = 'edit-diagnostics'`;
    }
  });

  it('일반 링크로만 이뤄진 문단을 검토하고 링크 구조와 제품 멘션은 유지한다', async () => {
    queries = [];
    completion.mockReset();
    const heading = '<h2>추천 대상</h2>';
    const link =
      '<a href="https://fixture.invalid/help?a=1&amp;b=2" title="공식 도움말"><strong>모든 팀에 적합합니다.</strong></a>';
    const mention = `<a href="#darun-product-${'a'.repeat(64)}">제품 이름</a>`;
    const content = `${heading}<p>${link}</p><p>${mention}</p>`;
    await client`insert into magazines (id,slug,title,author_id,background_image_url,content)
      values ('review-linked','review-linked','리뷰','user-a','',${content})`;
    const run = () =>
      executeListOperation(`mutation {reviewMagazine(id:"review-linked",expectedRevision:0){
        stale suggestions { start original rationale proposed sourceHtml replacementHtml }
      }}`);
    const rationale = '모든 팀에 적합하다는 판단을 뒷받침할 근거가 없습니다.';
    const respond = (paragraph: number, replacement: string) => ({
      content: JSON.stringify({ suggestions: [{ paragraph, rationale, replacements: [replacement] }] }),
      role: 'assistant' as const,
      refusal: null,
    });
    const proposed = '웹 Pro 팀을 위한 선택지 <검토 중> & 확인 필요';
    try {
      completion.mockResolvedValueOnce(respond(0, proposed));
      expect((await run()).data?.reviewMagazine).toEqual({
        stale: false,
        suggestions: [
          {
            start: `${heading}<p>`.length,
            original: '모든 팀에 적합합니다.',
            rationale,
            proposed,
            sourceHtml: link,
            replacementHtml:
              '<a href="https://fixture.invalid/help?a=1&amp;b=2" title="공식 도움말"><strong>웹 Pro 팀을 위한 선택지 &lt;검토 중&gt; &amp; 확인 필요</strong></a>',
          },
        ],
      });
      completion.mockResolvedValueOnce(respond(0, ' '));
      expect((await run()).errors?.[0]?.path).toEqual(['reviewMagazine']);
      completion.mockResolvedValueOnce(respond(1, '다른 제품 이름'));
      expect((await run()).errors?.[0]?.path).toEqual(['reviewMagazine']);
      expect(await client`select content, revision from magazines where id = 'review-linked'`).toEqual([
        { content, revision: 0 },
      ]);
    } finally {
      await client`delete from magazines where id = 'review-linked'`;
    }
  });

  it('관리자만 저장된 근거로 검토하며 변경된 저장본은 늦은 검토와 구별한다', async () => {
    completion.mockReset();
    const content =
      '<p>모든 소규모 팀에 적합하다. <a href="https://fixture.invalid/help">도움말</a></p><p>둘째 문단</p>';
    const usageRecord = { work: '외부 게스트 10명과 협업', plan: 'Pro', environment: '웹', scope: '문서 공유만 확인' };
    await client`insert into magazines (id,slug,title,author_id,background_image_url,content,usage_record)
      values ('review-private','review-private','리뷰','user-a','',${content},${JSON.stringify(usageRecord)}::jsonb)`;
    await client`insert into magazine_citations (magazine_id,position,title,url)
      values ('review-private',0,'공식 도움말','https://fixture.invalid/help')`;
    const source = `mutation($expected:Int!){reviewMagazine(id:"review-private",expectedRevision:$expected){
      stale suggestions { start original rationale proposed sourceHtml replacementHtml }
    }}`;
    const run = (admin: boolean, expected = 0) =>
      executeListOperation(source, { expected }, admin ? [AuthRole.Admin] : []);
    expect((await run(false)).errors).toBeDefined();
    expect(completion).not.toHaveBeenCalled();
    expect((await run(true, 1)).errors?.[0]?.extensions?.code).toBe('magazine/revision-conflict');
    const options = {
      rationale: '웹 Pro에서만 확인한 범위가 전체 소규모 팀을 뒷받침하지 못합니다.',
      paragraph: 0,
      replacements: ['웹 Pro 팀을 위한 선택지입니다. ', '도움말'],
    };
    const respond = (suggestions: object[]) => ({
      content: JSON.stringify({ suggestions }),
      role: 'assistant' as const,
      refusal: null,
    });
    completion.mockResolvedValueOnce(respond([options]));
    expect((await run(true)).data?.reviewMagazine).toEqual({
      stale: false,
      suggestions: [
        {
          start: 3,
          original: '모든 소규모 팀에 적합하다. 도움말',
          rationale: options.rationale,
          proposed: '웹 Pro 팀을 위한 선택지입니다. 도움말',
          sourceHtml: '모든 소규모 팀에 적합하다. <a href="https://fixture.invalid/help">도움말</a>',
          replacementHtml: '웹 Pro 팀을 위한 선택지입니다. <a href="https://fixture.invalid/help">도움말</a>',
        },
      ],
    });
    expect(JSON.parse(completion.mock.calls[0]![1]![1]!.content)).toMatchObject({
      usageRecord,
      citations: [{ title: '공식 도움말', url: 'https://fixture.invalid/help' }],
    });
    expect(await client`select content, revision, published_at from magazines where id = 'review-private'`).toEqual([
      { content, revision: 0, published_at: null },
    ]);
    expect(
      (await executeListOperation('{ magazine(id:"review-private"){content} }', {}, [])).data?.magazine
    ).toBeNull();

    const modelEntered = Promise.withResolvers<void>();
    const modelReply = Promise.withResolvers<{ content: string; role: 'assistant'; refusal: null }>();
    completion.mockImplementationOnce(() => {
      modelEntered.resolve();
      return modelReply.promise;
    });
    const pending = run(true);
    await Promise.race([
      modelEntered.promise,
      pending.then(() => {
        throw new Error('Review did not reach model');
      }),
    ]);
    try {
      const changed = await executeListOperation(
        `mutation { editMagazine(slug:"review-private",input:{expectedRevision:0,usageRecord:null}) { magazine { revision } } }`,
        {},
        [AuthRole.Admin]
      );
      expect(changed.data?.editMagazine).toEqual({ magazine: { revision: 1 } });
    } finally {
      modelReply.resolve(respond([options]));
    }
    expect((await pending).data?.reviewMagazine).toMatchObject({ stale: true });
    completion.mockResolvedValueOnce(respond([]));
    expect((await run(true, 1)).data?.reviewMagazine).toEqual({ stale: false, suggestions: [] });
    expect(JSON.parse(completion.mock.lastCall![1]![1]!.content)).toMatchObject({
      usageRecord: null,
      citations: [{ title: '공식 도움말' }],
    });
    completion.mockResolvedValueOnce(respond([{ ...options, replacements: ['새 문단', '도움말', '초과'] }]));
    expect((await run(true, 1)).errors).toBeDefined();
    await client`delete from magazines where id = 'review-private'`;
  });

  it('변경순 페이지는 발행순과 다른 커서를 쓰고 같은 시각의 글도 모두 반환한다', async () => {
    queries = [];
    await client`insert into magazines (id,slug,title,author_id,background_image_url,published_at,changed_at,change_reason)
      values ('new-a','new-a','A','user-a','','2021-01-01','2099-01-01','first'),
             ('new-b','new-b','B','user-a','','2020-01-01','2099-01-01','second')`;
    const page = (after?: string, changedOnly = true) =>
      executeListOperation(
        `query($after:String,$changed:Boolean!){
      publishedMagazines(first:1,after:$after,changedOnly:$changed){ edges{ node{slug} } pageInfo{endCursor} }
    }`,
        { after, changed: changedOnly },
        []
      );
    const first = (await page()).data?.publishedMagazines as { edges: unknown[]; pageInfo: { endCursor: string } };
    expect(first.edges).toEqual([{ node: { slug: 'new-b' } }]);
    const cursor = first.pageInfo.endCursor;
    expect((await page(cursor)).data?.publishedMagazines).toMatchObject({ edges: [{ node: { slug: 'new-a' } }] });
    expect((await page(cursor, false)).errors?.[0]?.extensions?.code).toBe('pagination/invalid-cursor');
  });
});
